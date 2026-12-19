import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createMapsProvider } from "@klikn/maps";
import { loadEnv } from "@klikn/shared";
import { z } from "zod";

const fixtureSchema = z.object({
  cityEnv: z.string(),
  areaEnv: z.string(),
  queries: z.array(z.object({ id: z.string(), text: z.string() })).length(10),
});

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fixture = fixtureSchema.parse(
  JSON.parse(readFileSync(join(root, "test/fixtures/queries.json"), "utf8")) as unknown,
);
const env = loadEnv();
const city = process.env[fixture.cityEnv];
const area = process.env[fixture.areaEnv];
if (!city || !area) {
  console.error("Set DEFAULT_CITY and DEFAULT_AREA before running maps-compare.");
  process.exit(1);
}

const bias = { city, area };
const amazon = createMapsProvider({ provider: "amazon", region: env.APP_REGION });
const googleKey = process.env.MAPS_GOOGLE_KEY;
const google = googleKey
  ? createMapsProvider({
      provider: "google",
      region: env.APP_REGION,
      googleKey,
    })
  : undefined;

let amazonHits = 0;
let googleHits = 0;

for (const query of fixture.queries) {
  const amazonPlaces = await amazon.searchPlaces(query.text, bias);
  const amazonOk = amazonPlaces.length > 0;
  if (amazonOk) amazonHits += 1;
  let googleNote = "skipped";
  if (google) {
    const googlePlaces = await google.searchPlaces(query.text, bias);
    const googleOk = googlePlaces.length > 0;
    if (googleOk) googleHits += 1;
    googleNote = googleOk ? `ok:${googlePlaces[0]?.name ?? ""}` : "miss";
  }
  console.log(
    `${query.id} ${query.text} amazon=${amazonOk ? `ok:${amazonPlaces[0]?.name ?? ""}` : "miss"} google=${googleNote}`,
  );
}

console.log(`amazonResolved=${amazonHits}/10`);
if (google) console.log(`googleResolved=${googleHits}/10`);
console.log(
  amazonHits >= 8
    ? "pick=amazon"
    : google && googleHits > amazonHits
      ? "pick=google"
      : "pick=amazon",
);
