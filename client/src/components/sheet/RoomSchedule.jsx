import { RoomGlyph } from '../icons'
import { formatArea, sqft } from '../../utils/format'

export default function RoomSchedule({ plan, activeRoom, onRoomHover }) {
  const labels = Object.fromEntries(plan.rooms.map((room) => [room.id, room.label]))
  const opensFrom = (room) => (room.entered_from === 'outside' ? 'Main entrance' : labels[room.entered_from] || '—')
  const total = plan.rooms.reduce((sum, room) => sum + room.carpet_area, 0)

  return (
    <div className="table-wrap">
      <table className="schedule">
        <caption className="visually-hidden">Room schedule: clear sizes, carpet areas and where each room opens from</caption>
        <thead>
          <tr>
            <th scope="col">No.</th>
            <th scope="col">Room</th>
            <th scope="col">Clear size</th>
            <th scope="col" className="num">Carpet area</th>
            <th scope="col">Opens from</th>
          </tr>
        </thead>
        <tbody>
          {plan.rooms.map((room, i) => (
            <tr key={room.id} className={activeRoom === room.id ? 'is-active' : undefined}
              onMouseEnter={() => onRoomHover?.(room.id)} onMouseLeave={() => onRoomHover?.(null)}>
              <td className="mono muted">{String(i + 1).padStart(2, '0')}</td>
              <th scope="row">
                <span className="schedule__room">
                  <RoomGlyph type={room.type} size={20} />
                  <span>
                    {room.label}
                    {room.master && <span className="tag">Master</span>}
                    {room.attached_to && <span className="tag">Attached</span>}
                  </span>
                </span>
              </th>
              <td className="mono nowrap">
                {(room.size_label || '').replace(' x ', ' × ')}
                <span className="schedule__sub">
                  {room.clear_width.toFixed(2)} × {room.clear_depth.toFixed(2)} m
                </span>
              </td>
              <td className="mono num nowrap">
                {formatArea(room.carpet_area)}
                <span className="schedule__sub">{sqft(room.carpet_area)} sq ft</span>
              </td>
              <td className="nowrap">{opensFrom(room)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <th scope="row">Total carpet area</th>
            <td />
            <td className="mono num nowrap">
              {formatArea(total)}
              <span className="schedule__sub">{sqft(total)} sq ft</span>
            </td>
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
