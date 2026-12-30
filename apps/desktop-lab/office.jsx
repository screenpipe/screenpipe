// screenpipe — AI that knows everything you've seen, said, or heard
// https://screenpipe.com
import React from "react";
import {
  Sheet,
  FileText,
  Folder,
  MessagesSquare,
  Presentation,
  ListChecks,
} from "lucide-react";
import { stamp } from "./meetings";

// December workdays. Project, contact, line items, then two exchanges and a handoff.
const projects = {
  15: [
    "Studio B",
    "Louis Martin",
    ["Northstar · 4821", 1200, "Freight on hold", 50, "Approved freight", 0],
    "Does Northstar have a separate delivery allowance?",
    "No, Sam said the order covers four units at $300 each. I’m checking the invoice.",
    "Which version should I send to Lena?",
    "Use the version with the window portrait. Please check the French headline on a small phone first.",
    "Load-in plan",
    "Meet Noah at the loading bay at 10:30. Reception needs the names of all four installers before they arrive.",
  ],
  14: [
    "Casting",
    "Lena Park",
    ["Talent", 1800, "Travel", 240, "Wardrobe", 320],
    "Are the casting reels ready?",
    "Two private links are in the client folder. Please don’t forward the downloads.",
    "Can we see movement as well as stills?",
    "Yes, both reels now open with a wide walking shot.",
    "Shortlist",
    "Invite both leads to the daylight test. Reserve the east wall for the first set of portraits.",
  ],
  11: [
    "December close",
    "Sam Patel",
    ["Crew overtime", 320, "Lighting", 720, "Props remaining", 180],
    "Did weekend hours land in the budget?",
    "Yes. I moved $320 from props to crew.",
    "Which light kit passed?",
    "The larger softbox. Raising it kept the reflection out of frame.",
    "Weekly report",
    "The budget is balanced. Leave the casting line open until Monday and send the lighting setup to Noah.",
  ],
  10: [
    "Brand direction",
    "Louis Martin",
    ["Web license", 260, "Print license", 180, "Color proofs", 45],
    "Does the type license include print?",
    "Both web and print are covered. I saved the terms to OneDrive.",
    "Can we simplify the mobile header?",
    "Keep the booking button and drop the second link.",
    "Art direction",
    "Warm whites and olive green. Give the headline breathing room and keep type off the portrait.",
  ],
  9: [
    "Spring launch",
    "Alex Rivera",
    ["Camera kit", 1200, "Stage rental", 950, "Editing", 650],
    "Which assets go live first?",
    "The landing page and three emails ship together. The film follows one week later.",
    "Is delivery in the Northstar quote?",
    "The $1,200 cap includes delivery. I’ll request written confirmation.",
    "Release schedule",
    "Send the first cut of the film after the site goes live. Louis owns the mobile review.",
  ],
  8: [
    "Booking flow",
    "Louis Martin",
    ["Research", 400, "Test devices", 180, "Design", 750],
    "Could you share the test script?",
    "Start on the homepage. Book a studio without opening the menu.",
    "How did the second test go?",
    "Two taps on mobile. Moving the booking link above the portrait worked.",
    "Usability findings",
    "Keep the call to action beside the title. Check tab order and Safari before the client walkthrough.",
  ],
  7: [
    "Location scout",
    "Noah Ellis",
    ["Studio West", 950, "Harbor Studio", 1250, "Permit", 65],
    "Do we need a truck permit?",
    "Yes, I’m checking the clearance first. There’s only room for one van.",
    "Which studio should I hold?",
    "West has daylight and two stages. Hold it for the 16th.",
    "Site access",
    "Permit SW-218 covers the loading bay. Send Lena the floor plan and ask reception about the freight lift.",
  ],
  4: [
    "Print production",
    "Lena Park",
    ["Test sheets", 35, "Recycled stock", 420, "Courier", 25],
    "Did you get the print samples?",
    "They’re at reception. I’ll check the green in daylight.",
    "Can the printer start the full run?",
    "Wait for a lighter proof. The first green dried too dark.",
    "Proof feedback",
    "Keep the recycled stock. Compare the next two sheets side by side before releasing 500 copies.",
  ],
  3: [
    "Homepage",
    "Louis Martin",
    ["Photography", 850, "Typography", 210, "Retouching", 380],
    "Can we show a full-bleed version?",
    "I’ll prepare two Figma frames for Friday.",
    "Which image has room for a title?",
    "The wide studio shot. The window portrait needs a separate headline.",
    "Design critique",
    "Compare a 48 px headline with a smaller mobile version. Leave a 3 mm bleed on the printed boards.",
  ],
  2: [
    "Winter shoot",
    "Sam Patel",
    ["Studio", 950, "Equipment", 1200, "Insurance", 150],
    "Can we afford another shooting day?",
    "One day works if we use the kit we already own.",
    "Is the backup booking refundable?",
    "West offers a full refund up to seven days before the shoot.",
    "Studio brief",
    "Find space for twelve people with a large window and step-free access. Check lighting availability with Noah.",
  ],
};
const icons = {
  Excel: [Sheet, "#28bd89"],
  Word: [FileText, "#538eff"],
  PowerPoint: [Presentation, "#f57955"],
  Teams: [MessagesSquare, "#9391ff"],
  Files: [Folder, "#efbb53"],
  "To Do": [ListChecks, "#57baff"],
};
export function addOffice(rows, date, calls) {
  const project = projects[date];
  if (!project) return rows;
  const [name, person, costs, q1, a1, q2, a2, title, brief] = project;
  const files = [
    name + ".xlsx",
    title + ".docx",
    name + " review.pptx",
    "Reference photos",
    "Supplier quotes.pdf",
  ];
  const budget = [0, 2, 4].map((i) => [
    costs[i],
    "$" + costs[i + 1].toLocaleString("en-US"),
  ]);
  const [headline, caption, handoff] = {
    15: [
      "A room in daylight",
      "Shoot against the east wall before noon. Keep the wide frame clear for the client walkthrough.",
      "Noah has the lighting plan. I’ll send the final crew list to reception.",
    ],
    14: [
      "Two faces in motion",
      "Review each reel without sound before comparing the stills.",
      "The client can stream both reels now. Send feedback in the casting folder.",
    ],
    11: [
      "December at a glance",
      "Crew costs rose, but the props credit covered the extra hours.",
      "The revised numbers are ready for Sam. Please log any remaining receipts by five.",
    ],
    10: [
      "Quiet color",
      "Pair warm paper tones with deep olive and a single serif headline.",
      "Louis has the revised palette. The type license is filed with the brand assets.",
    ],
    9: [
      "One launch, two releases",
      "Lead with the website and email. Give the film its own premiere.",
      "Alex signed off on the phased release. Please hold the film out of the first email.",
    ],
    8: [
      "Two taps to book",
      "Place the link where people look first. Keep it visible on the narrowest screens.",
      "Louis finished the mobile pass. I’ve added keyboard navigation to the test plan.",
    ],
    7: [
      "Studio West or Harbor?",
      "South-facing windows and a second stage make West the stronger choice.",
      "The studio is on hold. We still need final confirmation on van access.",
    ],
    4: [
      "Ink on uncoated stock",
      "Let both proofs dry overnight before comparing the greens.",
      "The print run is paused until Lena signs off on the new proof.",
    ],
    3: [
      "Let the image lead",
      "Compare typography over the wide frame with a completely clear portrait.",
      "Both frames are in Figma. Please leave comments on the mobile crop.",
    ],
    2: [
      "One day in December",
      "Reuse our camera kit and focus the budget on a flexible location.",
      "Sam approved a single shoot day. Please send refundable location options.",
    ],
  }[date];
  const entries = [
    ["Files", name, files.join(" · "), files],
    ["Teams", person, q1 + " " + a1, [q1, a1]],
    ["Excel", files[0], budget.map((x) => x.join(" ")).join(" · "), budget],
    ["Word", files[1], brief],
    ["PowerPoint", files[2], headline + " · " + caption, [headline, caption]],
    ["Teams", person, q2 + " " + a2, [q2, a2]],
    ["Word", name + " — review.docx", q2 + " " + a2],
    [
      "Files",
      name + " · Shared",
      null,
      [
        "Client feedback.docx",
        "Version history",
        name + " — review.docx",
        files[2],
        "Sign-off.pdf",
      ],
    ],
    [
      "PowerPoint",
      name + " · Next steps",
      title + " · " + brief,
      [title, brief],
    ],
    [
      "Teams",
      name + " · Project channel",
      "Mia Chen · " + handoff,
      ["Any updates on " + name + "?", handoff],
    ],
    ...calls.map((c) => [
      "To Do",
      c.title + " · Tasks",
      c.tasks.join(" · "),
      c.tasks,
      c.end,
    ]),
  ];
  // Fit additional work into genuine gaps. Never split a call or change original timestamps.
  const occupied = rows.map((r) => r[7]);
  for (const [i, [app, label, body, detail, after]] of entries.entries()) {
    const target = after != null ? after + 6 : 10 + i * 48;
    let best = null,
      score = Infinity;
    for (let m = 6; m <= (date === 15 ? 470 : 485); m++) {
      if (
        m < (after ?? 0) ||
        calls.some((c) => m >= c.start && m < c.end) ||
        occupied.some((t) => Math.abs(t - m) < 5)
      )
        continue;
      if (Math.abs(m - target) < score) {
        score = Math.abs(m - target);
        best = m;
      }
    }
    if (best === null) continue;
    occupied.push(best);
    const [glyph, color] = icons[app];
    rows.push([
      stamp(best),
      app,
      label,
      glyph,
      color,
      body ?? detail.join(" · "),
      null,
      best,
      null,
      { name, person, detail },
    ]);
  }
  return rows.sort((a, b) => a[7] - b[7]);
}
export function OfficeFrame({ row, win, Chrome }) {
  const [time, app, label, Glyph, , body, , , , { name, person, detail }] = row;
  const files = app === "Files",
    slides = app === "PowerPoint",
    chat = app === "Teams";
  const brand = files ? (win ? "File Explorer" : "Finder") : app;
  return (
    <div className="snapshot">
      <div className={"native officeDoc office" + app.replace(" ", "")}>
        <Chrome win={win} name={label + "  ·  " + brand} />
        <div className="officeRibbon">
          <Glyph />
          {files
            ? "OneDrive　 /　 Studio West　 /　 " + name
            : chat
              ? "Chat　　 Teams　　 Activity"
              : app === "To Do"
                ? "My Day　　 Important　　 Planned"
                : "File　　 Home　　 Insert　　 Review　　 View"}
        </div>
        {app === "Excel" ? (
          <div className="workGrid">
            <div>fx　　 {name}　 /　 December 2026</div>
            <table>
              <thead>
                <tr>
                  {["", "A", "B", "C", "D"].map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ["Item", "Amount", "Owner", "Period"],
                  ...detail.map(([key, value]) => [
                    key,
                    value,
                    "Mia Chen",
                    "Dec 2026",
                  ]),
                  ["", "", "", ""],
                  ["", "", "", ""],
                ].map((line, i) => (
                  <tr key={i}>
                    <th>{i + 1}</th>
                    {line.map((v, j) => (
                      <td key={j}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <footer>
              ＋　　 <b>{name}</b>　　 Forecast　　 Actuals
            </footer>
          </div>
        ) : slides ? (
          <div className="deck">
            <article>
              <small>STUDIO WEST　 /　 {name.toUpperCase()}</small>
              <h2>{detail[0]}</h2>
              <p>{detail[1]}</p>
            </article>
            <aside />
          </div>
        ) : chat ? (
          <div className="workChat">
            <aside>
              <b>Recent</b>
              <strong>{person}</strong>Studio West
              <br />
              Mia Chen
              <br />
              Production
            </aside>
            <article>
              <b>{label}</b>
              <p>
                {person}　{time}
              </p>
              <div>{detail[0]}</div>
              <div>{detail[1]}</div>
            </article>
          </div>
        ) : files || app === "To Do" ? (
          <div className="workFiles">
            <aside>
              Home
              <br />
              OneDrive
              <br />
              Documents
              <br />
              Projects
            </aside>
            <article>
              <b>{label}</b>
              {detail.map((v) => (
                <div key={v}>
                  {!files ? (
                    <ListChecks />
                  ) : v.includes(".") ? (
                    <FileText />
                  ) : (
                    <Folder />
                  )}
                  {v}
                </div>
              ))}
            </article>
          </div>
        ) : (
          <div className="workWord">
            <article>
              <small>Studio West　 /　 {name}</small>
              <h2>{label.replace(".docx", "")}</h2>
              <p>{body}</p>
              <footer>Mia Chen　 ·　 {time}</footer>
            </article>
          </div>
        )}
      </div>
    </div>
  );
}
