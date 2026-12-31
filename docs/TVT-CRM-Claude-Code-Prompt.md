# Claude Code prompt: add the TVT-CRM design

Copy everything below the line into Claude Code. First do steps 1 to 4 in `docs/UI-INTEGRATION-GUIDE.md`.

---

The app already works. Do three things: rename it to TVT-CRM, redesign the interface, and add one public landing page. Touch nothing else.

Everything you need is in the folder `tvt-crm-ui/`:

| Folder | What it holds | How to use it |
|---|---|---|
| `design/html/` | 17 finished screens as plain HTML | The exact target: structure, spacing, words and drawings |
| `design/css/` | `tokens.css` (colours, fonts), `app.css`, `landing.css`, `login.css`, `report.css` | The exact values. All breakpoints are in here |
| `design/js/` | Small preview scripts | Shows how a control behaves. Do not copy them into the app |
| `design/svg/` | Logo and the three login backgrounds | Copy to `public/` |
| `react/` | Typed components for the graphics, and a colour map for shadcn/ui | Copy, then fit them to the project |
| `images/` | 47 PNG screenshots | Compare your result with these |
| `docs/` | Integration guide and system overview | Read both before you plan |

Read the HTML and CSS of a screen before you build it. Do not guess from the picture. If picture and code differ, the code wins. If a design file and the system overview differ, the overview wins and you tell me.

Every page has the same screens at desktop (1440), tablet (820) and phone (390). If the app still has a hotel login, a Niyojan login, tickets or a separate Referrals page, do not redesign or delete them. List them and ask me.

First look through the project and tell me which files hold the theme, the layout, the shared components and the pages. Then show me a short plan and wait for my yes. Work on a new Git branch called `ui-tvt-crm`. Do not commit the folder `tvt-crm-ui/` to a public repository, and make sure the build does not include it. Leave it out of TypeScript, the linter and the Tailwind class scan, so no design file affects the app.

## How to bring the design in

- Use the framework, routes and components the project already has. Restyle the existing buttons, inputs, tables and dialogs through the theme. Do not paste whole HTML pages over working pages
- If the project uses Tailwind, turn `tokens.css` into theme values and write utilities. If it uses shadcn/ui, use `react/theme-shadcn.css` as the map. Note the two different meanings of `--muted` described there
- The layout uses container queries on `.page`. Keep container queries, or change them to normal breakpoints at the same widths: 620, 900, 1000 (login only) and 1120. The landing page has its own widths in `landing.css`
- Make the class names fit the project's own style. The names in the CSS are only there to be readable
- `react/hour-lines.tsx`, `charts.tsx`, `brand.tsx` and `login-art.tsx` are ready to use. They take data as props and calculate no money. If the project already uses a chart library, keep it for the line charts and give it the colours below
- Replace the sample names and figures in each screen with what the existing data calls return

## Security, no exceptions

- The Supabase secret key stays on the server. It never goes into browser code, a `NEXT_PUBLIC_` variable, a log or this chat
- Never print or commit passwords or keys. If you find one in the code, tell me where, without repeating it
- The landing page and login page are public, so they load no data
- Do not hide private data with CSS. If a screen must not show something, it must not reach the browser

## Name

The system is now called **TVT-CRM**, written exactly so. Replace the old name wherever a person can read it: page titles, menus, login, emails the app sends, the browser tab, the app manifest, the README. Replace the logo and favicon with the four-line mark, `design/svg/logo-mark.svg`. Do not rename database objects, environment variables, API routes, the repository or cloud projects.

## Do not change

- Database, SQL, access rules, API calls, server functions, login logic, routes, form checks or any calculation
- Who can log in and what leaves the system. The Super Admin is the only login. The hotel and Niyojan only receive a report file. The Niyojan file holds IDs and hours, never a name, contact detail, rate or amount
- The rules in the database: a locked month cannot be changed, a month with unreviewed hours cannot be locked, approved hours are never more than recorded hours, and an amount is never typed
- The words on screen, apart from the name, unless a label must be shorter to fit a phone
- The framework or component library already in the project. Add no new library unless you ask me first

The figures in the design are samples. Every number on screen must keep coming from the existing data calls. If a visual change seems to need a logic change or data the app does not have, stop and ask.

## Fonts

- **Bricolage Grotesque** for page titles, panel titles and large figures, weight 600
- **Plus Jakarta Sans** for everything else, weights 400 and 600
- **Instrument Serif**, italic, only for the red words in a landing page heading and for "Welcome back", "Hours in" and "Amounts out" on the login page. Never inside the app
- All are free on Google Fonts. Load them the way the project already loads fonts, for example `next/font/google` in Next.js. Fallback: sans-serif, and Georgia for the serif
- IDs and login emails use the system monospace font
- Use `font-variant-numeric: tabular-nums` in tables so the figures line up
- Page title 28, main figure 40 on a phone and up to 60 on a desktop, panel title 18, body 15, table 14, labels 13. Nothing smaller than 13, except the day table on a phone. Text inside inputs is 16, so iPhones do not zoom in

## Colours

The colours follow tomatovation.com: red, black, grey and white. Define these once as theme variables. Replace every fixed colour in the code with a variable, so no old colour is left.

| Variable | Value | Use |
|---|---|---|
| red | #DF3139 with white text (hover #B51F27) | Main buttons, current menu item, chart bars, progress |
| red-dark | #A3131C, links #B51F27 (hover #7F0F16) | Red text on white or on pale red |
| red-soft | #FDE6E4, lines #F5C5C2 | Panel that needs a reply or action |
| black | #141212 with white text, labels #CBC5C3 | Main figure card, first summary tile, selected filter, what TVT keeps in the charts |
| sidebar | #2E2A29 with #E3DFDD text (hover #443E3C), group labels #A8A19E | Menu, top bar on phone and tablet |
| menu-badge | #FFFFFF with #A3131C text | Counts in the menu |
| ground | #F4F3F2 | Page background |
| ground-grey | #EBEBEB, ray lines #D3CFCD | Area behind the figure card, landing headline |
| block-grey | #E3E0DE | Approval and information panels |
| surface | #FFFFFF, totals rows #F5F4F3 | Panels |
| line | #DEDAD8, inside tables #E8E5E4, inputs #C5BFBC | Borders |
| ink | #141212 | Main text |
| muted | #625C5A | Labels and second lines |
| line-1 to line-6 | #DF3139, #141212, #8C8583, #F2797C, #8E1219, #CBC5C3 | Hour lines and hotel lines, in this order |
| chart-approved | #DF3139 | Approved hours, trend line |
| chart-weekend | #F2A3A4 | Approved hours on weekends |
| chart-not-approved | #BDB7B5 | Hours not approved |
| share-hotel, share-tvt, share-partner | #DF3139, #141212, #F2A3A4 | The three shares in Financial analysis |
| estimate | #F6A9A9 with #3D0508 text | Estimate label on the black card |
| chip-normal | #E3DFDD with #2E2A29 text | Active, Final, Saved, Approved, Assigned |
| chip-attention | #FCDCDB with #A3131C text | To review, To lock, Faulty, Partly saved, Not taken |
| chip-quiet | #E8E5E4 with #57504E text | Estimate, Part approved, Available |
| focus | #141212, white on dark or red areas | Keyboard focus outline |

Flat colours only. The two exceptions are the thin ray lines on the landing page and the dark red glow behind the login clock. Red is used for the main action, the current page and chart data, so it must not be the only sign of an error: always write the status in words too. A delete button asks for confirmation as it does now.

## Shape

- Panels: 28px corners, 1px border, no shadow, 22px gap. Most are white. Information panels are grey, the panel that needs action is pale red, the manual upload is solid red
- Buttons: fully rounded, at least 44px high. Inputs: 12px corners, at least 44px high. On the login page the inputs have no box, only a line below
- Icons: one outline set with the same line thickness everywhere. Use the project's icon library if it has one, otherwise take the icons from `react/brand.tsx` and the HTML. No emoji

## Graphics

Build each one as a reusable component that takes real data.

| Component | What it does |
|---|---|
| Hour lines | The signature graphic of TVT-CRM, described below. At the top of the Dashboard |
| Logo mark | `LogoMark`. Four red and white lines coming together on a black rounded square |
| Sidebar skyline | `SidebarSkyline`. One unbroken red line that draws four small hotels, from the left edge of the sidebar to the right edge, just above the user name. Desktop only. No stars above it. The drawing takes its own space, so it never crosses a menu item, and the line has no loose ends. Decoration only, no movement |
| Six-month hotel lines | On Performance: one line per hotel, legend below, colours line-1 to line-6 |
| Split pie | `SplitPie`. On Financial analysis: what the hotels earn, what TVT keeps and what the referral partner gets, with amount and percentage beside it |
| Hotel bars and month bars | On Financial analysis: amount per hotel with the TVT fee next to it, and amount per month |
| Day by day line | On Financial analysis: recorded hours as a dashed grey line, approved hours as a red line |
| Report page | The A4 layout of the two report files, also used as the small preview on Reports |
| The red line | The landing page graphic. One red line, 5px on every screen, that starts in a hotel room and runs through every drawing down to the last section. It must join exactly from one part to the next at every width, with no gap and no loose end. Copy the SVG drawings from `design/html/landing.html` with their rules in `landing.css`, and keep them as separate components |
| Daily bars | `DayBars`. One bar a day, approved below and not approved on top. Weekends lighter. Legend above |
| Small trend line | Last 6 months of approved hours in each hotel row, desktop only |
| Small bar | Approval rate next to the percentage, desktop only |
| Login clock and lines | `LoginArt`. Described under Login |
| Initials tile | `InitialsTile`. Two letters for a hotel or employee. Never used in the Niyojan report |

**How to draw the hour lines.** The component is ready in `react/hour-lines.tsx`. These are its rules, in case you must change it. It takes a main figure and a list of sources, each with a label and a value.

- On the left a dark card with the main figure. On the right one white row for each source. A smooth line joins each row to the card, and the lines lie side by side where they meet it
- Line width = that source's share of the total, on one scale. Sources with zero get a row but no line
- The sources are the hotels, width by amount
- At most six rows. With more sources, show the five largest and one row called Others with the sum of the rest. If the existing data calls do not return what this needs, stop and ask
- With no hours yet, show the card and rows without lines
- At 900px and below, the card is on top, the lines run down and the sources stand in one row with initials and hours
- Draw it as SVG paths from the real values. Hide the SVG from screen readers, because the rows already say the same in words

Every chart on Financial analysis has a Chart and Table switch, and the table shows the same numbers. Each chart needs a text description for screen readers. A subtle load-in of 200ms is fine, but switch it off when the device asks for reduced motion.

## Landing page

A public page that needs no login. Put it at `/`. If `/` already does something, tell me what and ask before changing it. If the Super Admin is already logged in, keep what happens now.

The idea: the visitor follows one work shift, from a hotel room to the amount, along one red line.

| Order | Section | Drawing |
|---|---|---|
| 1 | Headline and Log in | A hotel cut open, with staff at work in the rooms. The red line starts in room 202 and leaves through the bottom |
| 2 | The Minute app counts five hours | Clock with five hours in red, and a phone |
| 3 | The hours come in | API, upload and typing joining in one record |
| 4 | The hours are checked | A record with recorded and approved hours and a large red check mark |
| 5 | Five hours become $25.00 | Five beads of an hour, five coins of $5, and the sum |
| 6 | The month is locked | A padlock made from a calendar |
| 7 | One login, two files | An open door for the Super Admin, and two report sheets for the hotel and Niyojan |
| 8 | Closing with Log in | The line ends in a ring. Below it a row of hotels drawn in one white line |

- Above 640px the drawings and texts stand side by side and change sides each time. At 640px and below there is one column: drawing first, then the text, with the red line running down the left side of the text
- Use the words from the design. Do not add claims, customer names, reviews or numbers. Keep the line saying all names and figures are sample data
- Do not mention the TVT fee, the commission or any percentage on this page, because anyone can open it
- The page is static: no database or API call, and its sample data stays in its own file
- The only movement is the small red recording light. Switch it off when the device asks for reduced motion
- Log in goes to the existing login page. No sign-up
- Give each drawing that carries meaning a short text description. Hide the connecting lines from screen readers
- Add a page title, a description and a share image, and keep the page fast: inline SVG, no heavy images, no new library

## Screens

- **Login:** a large white clock in the middle of a charcoal page with a soft dark red glow. The clock has fine tick marks. The hours from 12 to 5 are black and a red line runs along the edge from 12 to 5, ending in a dot: five hours of work. The other hours are grey. Behind the clock a ribbon of thin lines in red, pink, white and grey flows from left to right. The small beads on the lines stand for recorded hours. "Hours in" stands top left, "Amounts out" bottom right. Do not redraw, simplify or restyle the clock
- **Login form:** inside the clock, in this order: logo mark, TVT-CRM, "Welcome *back*" with the second word in red, Email, Password with a Show button, a rounded red Log in button at full width, and the line "For the Super Admin only". The Show button switches the password between hidden and visible. Login errors appear above the button in words, in red-dark, and are announced to screen readers. No sign-up link. Log in is a real submit button of the existing form, where the preview has a link. Keep the existing login messages and the existing login code
- **Login on smaller screens:** up to 1000px wide the lines run above and below the clock. Up to 620px the clock becomes a tall rounded frame with the ribbon at the top, and the two captions are hidden. When a phone keyboard is open or the screen is low, the page scrolls and the button stays reachable. The cursor starts in the Email field on a desktop, not on a phone
- **Login drawing:** decoration only, hidden from screen readers. No movement

The menu, in this order. Small group labels stand above the items.

| Group | Menu item | What the screen shows |
|---|---|---|
| | Dashboard | Amount owed with hour lines, active hotels, employees to approve, approved hours, rows that failed. Manual upload. Hours each day, what needs action, hotels side by side, amounts by day |
| People and devices | Hotels | List with employees, employees on the Minute app, device IDs, rate and TVT fee. Add hotel form |
| | Hotels, one hotel open | Details, hourly rate with its dates, TVT fee, referral partner and commission, what this month gives, suspend |
| | Employees | Waiting for approval with an optional own rate, employees by hotel, import from a spreadsheet with a preview and a reason for each line that cannot be taken |
| | Devices | List with status, assign form with first and last day, add form. A device shows an ID, not a name |
| Hours and money | Hours | Everything that has arrived with its source, rows that failed with the reason, corrected upload, past imports, type hours form |
| | Amounts | Period, search by name, ID or city, hotels with hours, approval rate and amount, lock and unlock a month |
| | Amounts, one hotel open | Recordings of a day with an input for approved hours. The amount follows while typing. More than recorded shows a message and blocks saving |
| | Financial analysis | Period, four figures, split pie, amount by hotel, day by day line, amount by month, split for each hotel, CSV and PDF |
| Results | Performance | Summary tiles, six months for each hotel, approval rate, comparison with last month, employees |
| | Reports | Period and hotel, then two cards: hotel report and ID report, each with a preview, what is in the file, what is never in it, PDF and CSV |
| | History | Filters, then who changed what, when, before and after |
| | Minute app | Connection state, the three ways hours arrive, open questions for the Minute app team |

- The two report files follow `report-hotel.html` and `report-niyojan.html`. A month of 31 days and the total must fit on one A4 page. When there are more rows, continue on a next page, repeat the table head and number the pages. Change only how the PDF looks. The columns stay as `report_hours` and `report_ids` return them. Never add a column. Give the PDF its own file with no hotel name in the Niyojan file name or in the PDF properties
- While the split is not decided, keep a short notice on Financial analysis. A hotel without a percentage shows 0% and $0.00
- The list of open questions on the Minute app screen is a sample. Show what the app already shows there

A design screen may show a form beside a list where the app uses a pop-up, or a button for something the app cannot do yet, such as Export. Keep the app's own way of working and give it the new look. Do not add a function or an empty button. List every such difference for me.

The menu is a dark sidebar on the left on a desktop, about 248px wide, with small group labels, the logo on top and the user name and Log out at the bottom. If the app uses a different menu name for a page that exists, tell me and keep the route as it is. Do not create a page that does not exist without asking.

## Responsive rules

Build for the phone first, then larger screens.

| Width | Layout |
|---|---|
| Up to 620px | One column. Top bar with a Menu button. Page buttons share the full width. The dark figure card on top, the lines running down from it, the sources in one row below. Each wide table row becomes a small block: name on top, labelled values in three columns below |
| 621 to 900px | One column of panels. Top bar with a Menu button. Tables stay as tables, with tighter spacing and no small charts |
| 901 to 1120px | Sidebar on the left. One column of panels |
| 1121px and above | Sidebar on the left, with panels side by side as in the desktop design |
| Above 1930px | Content stops growing at 1680px and stays centred |

- The page itself never scrolls sideways at any width from 320px up. A table too wide for its panel scrolls inside the panel
- The phone menu closes after choosing a page and with the Escape key, and keyboard focus returns to the Menu button
- Charts resize with their panel and show fewer date labels on a phone
- Pop-ups fit the phone screen and scroll inside
- Tables with two or three columns, and the report previews, stay as tables on a phone
- Check phone landscape, and text zoomed to 200 percent, above all on the login page

## Apply it everywhere

Not only the dashboards. Every page in the menus above, all forms and pop-ups, and every loading, empty and error state.

## Order of work

Stop after each stage and show me screenshots.

1. Theme variables, fonts, icons, buttons, inputs, tables, panels, labels
2. Graphics components, starting from `react/`
3. Name and logo everywhere, login, sidebar, phone top bar, page header
4. Dashboard, Hotels, Employees, Devices
5. Hours and Amounts, with the opened hotel
6. Financial analysis, Performance, History, Minute app
7. Reports and the two report files
8. Landing page
9. Final check

## Finished when

- The build, linter, type check and all existing tests pass, with no test changed to make it pass
- `git diff` shows no change to SQL, API calls, access checks or calculations. List any file where you were unsure
- A search finds no old colour values, old font names or old system name in anything a person can read
- No sample figure is typed into the dashboards. Sample data exists only in the landing page's own file
- A test ID report as PDF and as CSV, opened as text, holds no hotel name, employee name, contact detail, rate or amount, also not in the file name or file properties. If one already did before the redesign, tell me and do not hide it
- An approved figure above the recorded hours, and a change in a locked month, are still refused by the database
- Each page was compared with its picture in `images/` at 1440, 820 and 390
- Screenshots of every page at 320, 390, 820, 1024, 1440 and 1920 show no sideways scroll, cut-off text or overlap
- No violet, indigo or purple is left anywhere
- Nothing from `design/js/` and no sample HTML page is part of the build
- Text contrast is at least 4.5 to 1, and every control works by keyboard with a visible focus outline
