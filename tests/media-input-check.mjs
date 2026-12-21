import assert from "node:assert/strict";
import { imageFileToInlineData, validatePhotoFile } from "../src/media-input.js";

assert.doesNotThrow(() => validatePhotoFile({ type: "image/png", size: 1024 }));
assert.throws(
  () => validatePhotoFile({ type: "text/plain", size: 1024 }),
  /Choose an image file/
);
assert.throws(
  () => validatePhotoFile({ type: "image/jpeg", size: 13 * 1024 * 1024 }),
  /under 12 MB/
);

let canvasSize;
let bitmapClosed = false;
globalThis.createImageBitmap = async () => ({
  width: 3200,
  height: 2400,
  close() {
    bitmapClosed = true;
  },
});
globalThis.document = {
  createElement(tag) {
    assert.equal(tag, "canvas");
    return {
      width: 0,
      height: 0,
      getContext() {
        return {
          fillRect() {},
          drawImage() {},
        };
      },
      toBlob(callback, mimeType) {
        canvasSize = [this.width, this.height];
        callback(new Blob(["compressed image"], { type: mimeType }));
      },
    };
  },
};
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    const bytes = Buffer.from(await blob.arrayBuffer()).toString("base64");
    this.result = `data:${blob.type};base64,${bytes}`;
    this.onload();
  }
};

const inlineData = await imageFileToInlineData({
  type: "image/png",
  size: 2048,
});
assert.deepEqual(canvasSize, [1600, 1200]);
assert.equal(inlineData.inlineData.mimeType, "image/jpeg");
assert.equal(inlineData.inlineData.data, Buffer.from("compressed image").toString("base64"));
assert.equal(bitmapClosed, true);

console.log("PASS  Photo input validates image types and source-size limits");
console.log("PASS  Photos are resized, compressed, and converted to inline AI data");
