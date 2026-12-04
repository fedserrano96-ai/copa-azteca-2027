// Private list of Copa Azteca registrations for the organizers' page (/admin).
// Needs two environment variables in Vercel:
//   AIRTABLE_TOKEN  - Airtable token with data.records:read (and :write for the form) on the base
//   ADMIN_PASSWORD  - the password organizers type on /admin
// Without the right password it returns nothing.

import { timingSafeEqual, createHash } from "node:crypto";

const BASE_ID = process.env.AIRTABLE_BASE_ID || "appDlwD5Sd9PLzNxH";
const TABLE_ID = process.env.AIRTABLE_TABLE_ID || "tblP0JJFJM3B9o6f4";

const FIELDS = [
  "Registrant", "Type", "Payment status", "Division", "Team name", "Contact name", "Email", "Phone",
  "City", "Country", "Roster size", "Position", "Experience", "Play with", "Hotel interest", "Notes", "Submitted at",
];

const hash = (s) => createHash("sha256").update(String(s)).digest();
function passwordOk(given) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || !given) return false;
  return timingSafeEqual(hash(given), hash(expected));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!process.env.ADMIN_PASSWORD) return res.status(503).json({ error: "not_configured" });

  const auth = req.headers.authorization || "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!passwordOk(given)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return res.status(401).json({ error: "wrong_password" });
  }
  if (!process.env.AIRTABLE_TOKEN) return res.status(503).json({ error: "not_configured" });

  const records = [];
  let offset;
  try {
    do {
      const qs = new URLSearchParams({ pageSize: "100" });
      FIELDS.forEach((f) => qs.append("fields[]", f));
      qs.append("sort[0][field]", "Submitted at");
      qs.append("sort[0][direction]", "desc");
      if (offset) qs.set("offset", offset);
      const r = await fetch(`https://api.airtable.com/v0/${BASE_ID}/${TABLE_ID}?${qs}`, {
        headers: { Authorization: `Bearer ${process.env.AIRTABLE_TOKEN}` },
      });
      if (!r.ok) {
        const body = await r.text();
        console.error("Airtable read error", r.status, body);
        return res.status(502).json({ error: r.status === 403 || r.status === 401 ? "airtable_no_read" : "airtable_error" });
      }
      const j = await r.json();
      j.records.forEach((rec) => records.push({ id: rec.id, ...rec.fields }));
      offset = j.offset;
    } while (offset);
  } catch (e) {
    console.error("Airtable request failed", e);
    return res.status(502).json({ error: "airtable_error" });
  }

  return res.status(200).json({ records, fetchedAt: new Date().toISOString() });
}
