import { serve } from "inngest/next";
import { inngest } from "@/inngest/client";
import { functions } from "@/inngest/functions";

// Los pasos con IA pueden tardar varios minutos.
export const maxDuration = 300;

export const { GET, POST, PUT } = serve({ client: inngest, functions });
