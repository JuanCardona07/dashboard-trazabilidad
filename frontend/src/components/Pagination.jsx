export default function Pagination({
  page,
  totalPages,
  onChange,
  className = "",
}) {
  if (!totalPages || totalPages <= 1) return null;

  const prev = () => onChange(Math.max(1, page - 1));
  const next = () => onChange(Math.min(totalPages, page + 1));

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <button
        onClick={prev}
        disabled={page === 1}
        className="px-3 py-1.5 rounded border disabled:opacity-50"
        aria-label="Página anterior"
      >
        ‹
      </button>
      <span className="text-sm text-gray-600">
        Página {page} de {totalPages}
      </span>
      <button
        onClick={next}
        disabled={page === totalPages}
        className="px-3 py-1.5 rounded border disabled:opacity-50"
        aria-label="Página siguiente"
      >
        ›
      </button>
    </div>
  );
}
