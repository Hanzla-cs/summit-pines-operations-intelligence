import { Panel } from "./panel";

const staffing = [
  { name: "Standard coverage", coreAgents: 5, flexAgents: 0 },
  { name: "Coverage with flex", coreAgents: 5, flexAgents: 2 },
];
const coreHours = 6;
const flexHours = 3;
const coreRate = 27;
const flexRate = 34;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export function IllustrativePlanning({ active }: { active: string }) {
  const showCosts = active === "scenarios";
  return <>
    <div className="case-context" role="note">
      <strong>Illustrative planning example</strong>
      <p>Headcounts, hours and rates are fictional inputs for one planning window. They are independent of the active dataset. The example estimates labor cost only.</p>
    </div>
    {(active === "staffing" || showCosts) && <Panel
      title={showCosts ? "Labor cost comparison" : "Coverage comparison"}
      subtitle="Five core agents cover six hours. The flex option adds two agents for three hours."
    >
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable planning table">
        <table aria-label={showCosts ? "Illustrative labor costs" : "Illustrative staffing coverage"}>
          <thead><tr><th scope="col">Scenario</th><th scope="col">Core hours</th><th scope="col">Flex hours</th>
            <th scope="col">{showCosts ? "Estimated labor cost" : "Total agent-hours"}</th></tr></thead>
          <tbody>{staffing.map(plan => {
            const core = plan.coreAgents * coreHours;
            const flex = plan.flexAgents * flexHours;
            return <tr key={plan.name}><th scope="row">{plan.name}</th><td>{core}</td><td>{flex}</td>
              <td>{showCosts ? dollars.format(core * coreRate + flex * flexRate) : core + flex}</td></tr>;
          })}</tbody>
        </table>
      </div>
      {showCosts && <p className="table-note">Illustrative rates are {dollars.format(coreRate)} per core agent-hour and {dollars.format(flexRate)} per flex agent-hour.</p>}
    </Panel>}
    {active === "options" && <Panel title="Impact of flex coverage">
      <p>Moving from standard to flex coverage adds six agent-hours. Confirm availability and budget before adding coverage to a real schedule.</p>
    </Panel>}
    {active === "recommendations" && <Panel title="Evidence to collect before staffing">
      <ul>
        <li>Use the demand heatmap to identify hours worth reviewing.</li>
        <li>Confirm work duration, staff availability and labor rates.</li>
        <li>Measure wait times and staffing costs before evaluating a real change.</li>
      </ul>
    </Panel>}
  </>;
}
