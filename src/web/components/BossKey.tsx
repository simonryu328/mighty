// The original's 보스키: one key hides the game behind something dull. Ours is a budget sheet.
const ROWS = [
  ['Office supplies', 1240, 1180, 1305],
  ['Travel', 3820, 4010, 3655],
  ['Software licences', 2150, 2150, 2210],
  ['Training', 900, 640, 1120],
  ['Facilities', 5400, 5390, 5460],
  ['Catering', 610, 720, 580],
  ['Contractors', 7300, 6980, 7450],
  ['Hardware', 2600, 2890, 2410],
];

export function BossKey({ onClose }: { onClose: () => void }) {
  return (
    <div class="boss" onClick={onClose} role="dialog" aria-label="Spreadsheet">
      <div class="boss__bar">Q3 budget review — draft 4</div>
      <div class="boss__menu">File  Edit  View  Insert  Format  Data  Help</div>
      <table class="boss__grid">
        <thead>
          <tr>
            <th />
            <th>A</th>
            <th>B</th>
            <th>C</th>
            <th>D</th>
            <th>E</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>1</th>
            <td>Cost centre</td>
            <td>July</td>
            <td>August</td>
            <td>September</td>
            <td>Variance</td>
          </tr>
          {ROWS.map(([name, a, b, c], i) => (
            <tr key={name as string}>
              <th>{i + 2}</th>
              <td>{name}</td>
              <td>{(a as number).toLocaleString()}</td>
              <td>{(b as number).toLocaleString()}</td>
              <td>{(c as number).toLocaleString()}</td>
              <td>{(((c as number) - (a as number)) / (a as number) * 100).toFixed(1)}%</td>
            </tr>
          ))}
          {Array.from({ length: 14 }, (_, i) => (
            <tr key={i}>
              <th>{i + 10}</th>
              <td />
              <td />
              <td />
              <td />
              <td />
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
