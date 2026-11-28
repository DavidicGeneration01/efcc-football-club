import { saveMediaDetailsAction } from "@/app/admin/(dashboard)/media/actions";
import { MEDIA_CATEGORIES } from "@/lib/media";

export function MediaEditForm({
  mediaId,
  title,
  description,
  category
}: {
  mediaId: string;
  title: string;
  description: string | null;
  category: string | null;
}) {
  return (
    <details className="border-t border-neutral-200 pt-3">
      <summary className="cursor-pointer text-xs font-bold uppercase tracking-wider text-neutral-800">
        Edit details
      </summary>
      <form action={saveMediaDetailsAction} className="mt-4 space-y-3">
        <input type="hidden" name="mediaId" value={mediaId} />
        <div>
          <label htmlFor={`media-title-${mediaId}`} className="block text-xs font-bold">Title</label>
          <input
            id={`media-title-${mediaId}`}
            name="title"
            type="text"
            required
            maxLength={160}
            defaultValue={title}
            className="mt-1 w-full border border-neutral-300 px-3 py-2 text-sm focus:border-[#da291c] focus:outline-none"
          />
        </div>
        <div>
          <label htmlFor={`media-category-${mediaId}`} className="block text-xs font-bold">Category</label>
          <select
            id={`media-category-${mediaId}`}
            name="category"
            required
            defaultValue={category ?? ""}
            className="mt-1 w-full border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-[#da291c] focus:outline-none"
          >
            <option value="" disabled>Select a category</option>
            {MEDIA_CATEGORIES.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`media-description-${mediaId}`} className="block text-xs font-bold">Description or caption</label>
          <textarea
            id={`media-description-${mediaId}`}
            name="description"
            rows={3}
            maxLength={2000}
            defaultValue={description ?? ""}
            className="mt-1 w-full resize-y border border-neutral-300 px-3 py-2 text-sm focus:border-[#da291c] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="bg-[#da291c] px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#b51f17]"
        >
          Save changes
        </button>
      </form>
    </details>
  );
}
