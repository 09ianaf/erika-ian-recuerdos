import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://nprwdbdthawfdqdxdwzx.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_Yij1JSiYIJPp012h_86MHA_YUUHO9es";

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
