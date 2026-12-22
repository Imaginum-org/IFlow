import { attachmentProblem, resourceTypeFor } from "@/lib/attachments";
import { uploadImage } from "@/components/shared/ImageAttachments";
import { getDocUploadSignature } from "@/server/actions/doc.actions";

export const isWordFile = (file: File) => /\.docx$/i.test(file.name);
export const nameWithoutExtension = (file: File) => file.name.replace(/\.[a-z0-9]+$/i, "").slice(0, 150) || "Untitled";

/** Sends a file straight to the company's Cloudinary folder. */
export async function uploadDocFile(file: File) {
  const problem = attachmentProblem(file);
  if (problem) throw new Error(problem);
  const sig = await getDocUploadSignature();
  if (!sig.success) throw new Error(sig.error);
  const { cloudName, apiKey, timestamp, signature, folder, allowedFormats } = sig.data;
  const body = new FormData();
  body.append("file", file);
  body.append("api_key", apiKey);
  body.append("timestamp", String(timestamp));
  body.append("signature", signature);
  body.append("folder", folder);
  body.append("allowed_formats", allowedFormats);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceTypeFor(file.name)}/upload`, { method: "POST", body });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.secure_url) throw new Error(json?.error?.message ? `${file.name}: ${json.error.message}` : `${file.name} didn't upload. Try again.`);
  return { url: json.secure_url as string, publicId: json.public_id as string, resourceType: json.resource_type as "image" | "raw", bytes: (json.bytes as number) ?? file.size };
}

/**
 * The text of a Word file as HTML, read in the browser (the file itself isn't sent anywhere); its
 * pictures are uploaded like any other image. Pictures that can't be uploaded are counted and left out.
 */
export async function wordToHtml(file: File): Promise<{ html: string; lostImages: number }> {
  const mammoth = (await import("mammoth")).default;
  let lostImages = 0;
  const result = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      convertImage: mammoth.images.imgElement(async (image) => {
        try {
          const bytes = await image.readAsArrayBuffer();
          return { src: await uploadImage(new File([bytes], "image", { type: image.contentType })) };
        } catch {
          lostImages++;
          return { src: "" };
        }
      }),
    },
  );
  return { html: result.value, lostImages };
}
