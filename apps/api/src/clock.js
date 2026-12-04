import { Setting } from "./models.js";
async function serverNow() {
  if (process.env.ENABLE_TEST_CLOCK !== "true" || process.env.NODE_ENV === "production") {
    return /* @__PURE__ */ new Date();
  }
  const clock = await Setting.findOne({ key: "testClock" }).lean();
  return clock?.value instanceof Date ? clock.value : /* @__PURE__ */ new Date();
}
export {
  serverNow
};
