"use client";

export function ConfirmDeleteButton({
  label,
  confirmation
}: {
  label: string;
  confirmation: string;
}) {
  return (
    <button
      type="submit"
      onClick={event => {
        if (!window.confirm(confirmation)) event.preventDefault();
      }}
      className="border border-red-300 bg-white px-4 py-3 text-xs font-bold uppercase tracking-wider text-red-800 hover:bg-red-50"
    >
      {label}
    </button>
  );
}
