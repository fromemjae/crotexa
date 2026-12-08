import { supabase } from "@/data/remote/supabase";

/**
 * Deletes the account and all its server data (plan §8.G). Kept original files go first, through
 * the Storage API; the database refuses to continue while any remain. The caller then signs out,
 * which wipes this device.
 */
export async function deleteAccountRemote(userId: string): Promise<void> {
  if (!supabase) throw new Error("There is no account on this build.");
  const offline = "Couldn't delete your account. Check your connection and try again. Nothing on this phone was removed.";
  const bucket = supabase.storage.from("originals");
  for (let page = 0; page < 100; page++) {
    const { data, error } = await bucket.list(userId, { limit: 100 });
    if (error) throw new Error(offline);
    if (!data.length) break;
    const removed = await bucket.remove(data.map((f) => `${userId}/${f.name}`));
    if (removed.error || !removed.data?.length) throw new Error(offline);
  }
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw new Error(offline);
}
