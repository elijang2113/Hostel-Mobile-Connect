import { supabase } from "@/lib/supabase";

export async function uploadMedia(
  userId: string,
  uri: string,
  type: "image" | "audio" | "avatar",
  mimeType: string
): Promise<string> {
  const ext = mimeType.split("/")[1]?.replace("mpeg", "mp3") ?? (type === "image" ? "jpg" : "m4a");
  const filename =
    type === "avatar"
      ? `${userId}/avatar.${ext}`
      : `${userId}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;

  const response = await fetch(uri);
  const blob = await response.blob();

  const { error } = await supabase.storage
    .from("chat-media")
    .upload(filename, blob, { contentType: mimeType, upsert: type === "avatar" });

  if (error) throw new Error(error.message);

  const { data } = supabase.storage.from("chat-media").getPublicUrl(filename);
  return data.publicUrl;
}
