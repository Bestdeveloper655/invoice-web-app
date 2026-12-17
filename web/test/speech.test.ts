/**
 * Speaking a job instead of typing it. Run with `npm test`.
 */
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// As in invoice.test.ts: Node wants JSON imports marked, and extensions added.
registerHooks({
  load(url, context, next) {
    return url.endsWith(".json")
      ? next(url, { ...context, importAttributes: { type: "json" } })
      : next(url, context);
  },
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      if (!specifier.startsWith(".")) throw err;
      return next(`${specifier}.ts`, context);
    }
  },
});

const { LANGUAGES } = await import("../src/lib/invoice/documents.ts");
const { SPEECH_LOCALES, combine, defaultSpeechLanguage, speechErrorMessage, transcriptOf } =
  await import("../src/lib/speech.ts");

const phrase = (transcript: string, isFinal = true) => ({ isFinal, 0: { transcript } });

test("every invoice language can be spoken", () => {
  for (const { code } of LANGUAGES) assert.ok(SPEECH_LOCALES[code], code);
});

test("listens in the browser's language when the app has it", () => {
  assert.equal(defaultSpeechLanguage(["ur-PK", "en-US"]), "ur");
  assert.equal(defaultSpeechLanguage(["sw-KE", "de-AT"]), "de");
  assert.equal(defaultSpeechLanguage(["sw-KE"]), "en");
  assert.equal(defaultSpeechLanguage([]), "en");
});

test("finished phrases and the one being spoken are joined", () => {
  const heard = transcriptOf([
    phrase("two hours of logo design "),
    phrase(" at eighty dollars an hour", false),
    phrase("   "),
  ]);
  assert.equal(heard, "two hours of logo design at eighty dollars an hour");
  assert.equal(transcriptOf([]), "");
});

test("speech goes after what was typed, within the limit", () => {
  assert.equal(combine("For Malik Traders:", "three hours consulting"), "For Malik Traders: three hours consulting");
  assert.equal(combine("", " hello "), "hello");
  assert.equal(combine("abc", "defgh", 5), "abc d");
});

test("each failure says what to do, and a cancel says nothing", () => {
  assert.equal(speechErrorMessage("aborted"), null);
  assert.match(speechErrorMessage("not-allowed") ?? "", /microphone is blocked/);
  assert.match(speechErrorMessage("no-speech") ?? "", /didn't hear/);
  assert.match(speechErrorMessage("network") ?? "", /internet/);
  assert.match(speechErrorMessage("something-new") ?? "", /stopped unexpectedly/);
});
