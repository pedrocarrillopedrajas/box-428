import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const openAiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey || !openAiKey) {
    return json({ error: "Faltan secretos de configuración en Supabase." }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Inicia sesión para analizar la captura." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  const user = userData?.user;
  if (userError || !user) return json({ error: "Sesión no válida." }, 401);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let photoId: string;
  try {
    const body = await req.json();
    photoId = String(body.photo_id || "");
    if (!photoId) return json({ error: "Falta photo_id." }, 400);
  } catch {
    return json({ error: "Solicitud no válida." }, 400);
  }

  const { data: photo, error: photoError } = await admin
    .from("apple_watch_fotos")
    .select("id, entrenamiento_id, usuaria_id, storage_path")
    .eq("id", photoId)
    .eq("usuaria_id", user.id)
    .maybeSingle();
  if (photoError || !photo) return json({ error: "No se encuentra la captura o no tienes permiso." }, 404);
  if (!photo.storage_path.startsWith(user.id + "/")) {
    return json({ error: "La ruta de la captura no es válida." }, 403);
  }

  await admin.from("apple_watch_fotos").update({
    analisis_estado: "procesando",
    analisis_error: null,
  }).eq("id", photo.id);

  try {
    const { data: signed, error: signedError } = await admin.storage
      .from("apple-watch")
      .createSignedUrl(photo.storage_path, 300);
    if (signedError || !signed?.signedUrl) throw new Error("No se pudo acceder a la fotografía guardada.");

    const aiResponse = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + openAiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        input: [{
          role: "user",
          content: [
            {
              type: "input_text",
              text: `Analiza esta imagen. Es una posible captura del resumen de un entrenamiento de Apple Watch.
Devuelve exclusivamente un objeto JSON válido con estas claves:
{
  "es_apple_watch": boolean,
  "fc_media": number|null,
  "fc_maxima": number|null,
  "calorias_activas": number|null,
  "calorias_totales": number|null,
  "duracion_min": number|null,
  "zonas": string|null,
  "observaciones": string
}
Reglas:
- Extrae solo valores que se vean claramente en la imagen. Si no aparece un dato, usa null. No lo calcules ni lo inventes.
- Frecuencia cardíaca en pulsaciones por minuto; calorías como números enteros.
- Duración en minutos, admite decimales.
- Si se ven zonas cardíacas y sus tiempos, resume literalmente las zonas y tiempos en "zonas".
- Distingue calorías activas de calorías totales. No confundas duración con hora del día.
- Si la imagen no es una captura Apple Watch o no contiene datos de entrenamiento, es_apple_watch=false y deja los campos numéricos en null.
- "observaciones" debe explicar brevemente cualquier ambigüedad o dato no legible.`,
            },
            { type: "input_image", image_url: signed.signedUrl, detail: "high" },
          ],
        }],
        text: { format: { type: "json_object" } },
        max_output_tokens: 500,
      }),
    });
    const aiBody = await aiResponse.json();
    if (!aiResponse.ok) {
      const detail = aiBody?.error?.message || "El servicio de análisis no ha podido procesar la imagen.";
      throw new Error(detail);
    }

    const outputText = aiBody.output_text || (aiBody.output || [])
      .flatMap((item: any) => item.content || [])
      .filter((part: any) => part.type === "output_text")
      .map((part: any) => part.text)
      .join("\n");
    if (!outputText) throw new Error("El análisis no devolvió datos legibles.");
    const result = JSON.parse(outputText);
    if (result.es_apple_watch !== true) {
      throw new Error("No he reconocido una captura de entrenamiento del Apple Watch. Puedes probar con otra imagen.");
    }

    const numericKeys = ["fc_media", "fc_maxima", "calorias_activas", "calorias_totales", "duracion_min"];
    const clean: Record<string, number | null> = {};
    for (const key of numericKeys) {
      const value = result[key];
      clean[key] = typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
    }
    const { data: existing } = await admin
      .from("apple_watch_datos")
      .select("*")
      .eq("entrenamiento_id", photo.entrenamiento_id)
      .eq("usuaria_id", user.id)
      .maybeSingle();

    // Nunca sobrescribir valores que la persona ya haya introducido o corregido.
    const payload: Record<string, unknown> = {
      entrenamiento_id: photo.entrenamiento_id,
      usuaria_id: user.id,
    };
    for (const key of numericKeys) {
      payload[key] = existing?.[key] ?? clean[key];
    }
    payload.zonas = existing?.zonas || result.zonas || null;
    const { error: saveError } = await admin
      .from("apple_watch_datos")
      .upsert(payload, { onConflict: "entrenamiento_id" });
    if (saveError) throw new Error("No se pudieron guardar los datos reconocidos: " + saveError.message);

    const storedResult = { ...clean, zonas: result.zonas || null, observaciones: String(result.observaciones || "") };
    const { error: photoUpdateError } = await admin
      .from("apple_watch_fotos")
      .update({
        analisis_estado: "completado",
        analisis_resultado: storedResult,
        analisis_error: null,
      })
      .eq("id", photo.id);
    if (photoUpdateError) throw photoUpdateError;

    return json({ ok: true, result: storedResult, observaciones: storedResult.observaciones });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error desconocido al analizar la imagen.";
    await admin.from("apple_watch_fotos").update({
      analisis_estado: "error",
      analisis_error: message.slice(0, 500),
    }).eq("id", photo.id);
    return json({ error: message }, 422);
  }
});
