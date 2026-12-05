import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ success:false, message:"Método no permitido." }), { status:405, headers:{...corsHeaders,"Content-Type":"application/json"} });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ success:false, message:"Inicia sesión para continuar." }), { status:401, headers:{...corsHeaders,"Content-Type":"application/json"} });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const publishableKeys = Deno.env.get("SUPABASE_PUBLISHABLE_KEYS");
    const secretKeys = Deno.env.get("SUPABASE_SECRET_KEYS");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const publishableKey = publishableKeys ? JSON.parse(publishableKeys).default : anonKey;
    const secretKey = secretKeys ? JSON.parse(secretKeys).default : serviceKey;
    const adminPassword = Deno.env.get("ADMIN_MODE_PASSWORD");
    if (!supabaseUrl || !publishableKey || !secretKey || !adminPassword) {
      throw new Error("Faltan secretos de configuración de la función.");
    }

    const token = authHeader.slice("Bearer ".length);
    const authClient = createClient(supabaseUrl, publishableKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession:false, autoRefreshToken:false }
    });
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData.user) {
      return new Response(JSON.stringify({ success:false, message:"La sesión no es válida. Vuelve a iniciar sesión." }), { status:401, headers:{...corsHeaders,"Content-Type":"application/json"} });
    }

    const body = await req.json();
    const adminClient = createClient(supabaseUrl, secretKey, {
      auth: { persistSession:false, autoRefreshToken:false }
    });

    if (body.action === "unlock") {
      if (typeof body.password !== "string" || body.password !== adminPassword) {
        return new Response(JSON.stringify({ success:false, message:"La contraseña no es correcta." }), { status:403, headers:{...corsHeaders,"Content-Type":"application/json"} });
      }
      const { error } = await adminClient.from("profiles").update({ role:"admin" }).eq("id", userData.user.id);
      if (error) throw error;
      return new Response(JSON.stringify({ success:true }), { status:200, headers:{...corsHeaders,"Content-Type":"application/json"} });
    }

    if (body.action === "lock") {
      const { error } = await adminClient.from("profiles").update({ role:"viewer" }).eq("id", userData.user.id);
      if (error) throw error;
      return new Response(JSON.stringify({ success:true }), { status:200, headers:{...corsHeaders,"Content-Type":"application/json"} });
    }

    return new Response(JSON.stringify({ success:false, message:"Acción desconocida." }), { status:400, headers:{...corsHeaders,"Content-Type":"application/json"} });
  } catch (error) {
    return new Response(JSON.stringify({ success:false, message:error.message || "Error interno." }), { status:500, headers:{...corsHeaders,"Content-Type":"application/json"} });
  }
});
