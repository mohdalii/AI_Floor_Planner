import { formatArea, formatMetres, SQFT_PER_M2 } from '../utils/format'

export default function RoomSchedule({ plan, activeRoom, onRoomHover }) {
  const labels = Object.fromEntries(plan.rooms.map((room) => [room.id, room.label]))
  const opensFrom = (room) => {
    if (room.entered_from === 'outside') return 'Main entrance'
    return labels[room.entered_from] || '—'
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-stone-200 text-xs tracking-wide text-stone-500 uppercase">
          <tr>
            <th className="py-2 pr-4 font-medium">Room</th>
            <th className="py-2 pr-4 font-medium">Clear size</th>
            <th className="py-2 pr-4 font-medium">In metres</th>
            <th className="py-2 pr-4 text-right font-medium">Carpet area</th>
            <th className="py-2 font-medium">Opens from</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-100">
          {plan.rooms.map((room) => (
            <tr
              key={room.id}
              className={activeRoom === room.id ? 'bg-teal-50' : 'hover:bg-stone-50'}
              onMouseEnter={() => onRoomHover?.(room.id)}
              onMouseLeave={() => onRoomHover?.(null)}
            >
              <td className="py-2 pr-4 font-medium text-stone-800">
                {room.label}
                {room.master && <span className="ml-2 rounded bg-teal-100 px-1.5 py-0.5 text-xs text-teal-800">master</span>}
              </td>
              <td className="py-2 pr-4 whitespace-nowrap text-stone-700">{room.size_label}</td>
              <td className="py-2 pr-4 whitespace-nowrap text-stone-500">
                {formatMetres(room.clear_width)} × {formatMetres(room.clear_depth)}
              </td>
              <td className="py-2 pr-4 text-right whitespace-nowrap text-stone-700">
                {formatArea(room.carpet_area)}
                <span className="ml-1 text-xs text-stone-400">({Math.round(room.carpet_area * SQFT_PER_M2)} sq ft)</span>
              </td>
              <td className="py-2 text-stone-600">{opensFrom(room)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
