import { getSupabaseClient } from "./supabase-client.js";

export async function listPushSubscriptions() {
  const { data, error } = await getSupabaseClient()
    .from("admin_push_subscriptions")
    .select("subscription");
  if (error) {
    throw new Error(`No se pudieron leer las suscripciones push: ${error.message}`);
  }
  return (data || []).map((row) => row.subscription);
}

export async function savePushSubscription(subscription) {
  const { error } = await getSupabaseClient()
    .from("admin_push_subscriptions")
    .upsert({
      endpoint: subscription.endpoint,
      subscription,
      updated_at: new Date().toISOString()
    });
  if (error) {
    throw new Error(`No se pudo guardar la suscripción push: ${error.message}`);
  }
}

export async function removePushSubscription(endpoint) {
  const { error } = await getSupabaseClient()
    .from("admin_push_subscriptions")
    .delete()
    .eq("endpoint", endpoint);
  if (error) {
    throw new Error(`No se pudo retirar la suscripción push: ${error.message}`);
  }
}
