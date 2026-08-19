import assert from "node:assert/strict";
import test from "node:test";
import { handleError, SERVER_ERROR } from "../../src/lib/api";

test("unexpected API errors never expose implementation details to the client", async () => {
  const originalConsoleError = console.error;
  console.error = () => undefined;
  try {
    const response = handleError(new Error("private /storage/media path"));
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: SERVER_ERROR });
  } finally {
    console.error = originalConsoleError;
  }
});
