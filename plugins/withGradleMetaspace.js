/* A config plugin for the Google Play closed test's cloud build only.
 *
 * The hand-kept android/gradle.properties gives Gradle 1024m of metaspace:
 * with the 512m a prebuild writes, the build dies in
 * :expo-updates:kspReleaseKotlin. Expo's cloud build makes android/ afresh
 * from app.config.ts, so the closed track carries the setting here. It is not
 * used by the test track, whose configuration must stay exactly as build 35's
 * (see docs/superpowers/plans/2027-01-01-playtest-fixes-ledger.md). */
const { withGradleProperties } = require("expo/config-plugins");

const KEY = "org.gradle.jvmargs";
const METASPACE = "-XX:MaxMetaspaceSize=1024m";
const DEFAULT_ARGS = `-Xmx2048m ${METASPACE}`;

/** The gradle.properties items with Gradle's metaspace set to 1024m. */
function setMetaspace(items) {
  let found = false;
  const next = items.map((item) => {
    if (item.type !== "property" || item.key !== KEY) return item;
    found = true;
    const value = /-XX:MaxMetaspaceSize=\S+/.test(item.value)
      ? item.value.replace(/-XX:MaxMetaspaceSize=\S+/, METASPACE)
      : `${item.value} ${METASPACE}`;
    return { ...item, value };
  });
  return found ? next : [...next, { type: "property", key: KEY, value: DEFAULT_ARGS }];
}

function withGradleMetaspace(config) {
  return withGradleProperties(config, (gradle) => {
    gradle.modResults = setMetaspace(gradle.modResults);
    return gradle;
  });
}

module.exports = withGradleMetaspace;
module.exports.setMetaspace = setMetaspace;
