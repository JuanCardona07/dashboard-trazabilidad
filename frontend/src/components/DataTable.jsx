export default function DataTable({
  columns,
  rows,
  rowKey,
  empty = "Sin datos",
  dense = false,
  className = "",
  selectable = false,
  selectedIds = new Set(),
  onToggleRow,
  onToggleAll,
}) {
  const cellPad = dense ? "px-2 py-1.5" : "px-3 py-2.5";

  const allIds = rows.map((r, i) => (rowKey ? rowKey(r, i) : i));
  const allSelected =
    selectable &&
    allIds.length > 0 &&
    allIds.every((id) => selectedIds.has(id));
  const someSelected =
    selectable && !allSelected && allIds.some((id) => selectedIds.has(id));

  return (
    <div className={`overflow-auto border rounded-xl bg-white ${className}`}>
      <table className="min-w-full table-fixed">
        <thead className="bg-gray-50 sticky top-0 z-10">
          <tr>
            {selectable && (
              <th
                className={`${cellPad} w-10 text-left text-xs font-medium text-gray-600`}
              >
                <input
                  type="checkbox"
                  aria-label="Seleccionar todo"
                  checked={allSelected}
                  ref={(el) => {
                    if (el) el.indeterminate = someSelected;
                  }}
                  onChange={(e) => onToggleAll?.(e.target.checked)}
                />
              </th>
            )}
            {columns.map((c) => (
              <th
                key={c.key}
                className={`${cellPad} text-left text-xs font-medium text-gray-600 ${
                  c.className || ""
                }`}
              >
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td
                className={`${cellPad} text-gray-500`}
                colSpan={columns.length + (selectable ? 1 : 0)}
              >
                {empty}
              </td>
            </tr>
          )}
          {rows.map((r, i) => {
            const id = rowKey ? rowKey(r, i) : i;
            const checked = selectable && selectedIds.has(id);
            return (
              <tr key={id} className="border-t hover:bg-gray-50/60">
                {selectable && (
                  <td className={`${cellPad} w-10`}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => onToggleRow?.(id, e.target.checked)}
                      aria-label={`Seleccionar fila ${i + 1}`}
                    />
                  </td>
                )}
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={`${cellPad} text-sm ${c.className || ""}`}
                  >
                    {c.render ? c.render(r, i) : String(r[c.key] ?? "")}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
