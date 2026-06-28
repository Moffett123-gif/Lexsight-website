import "@testing-library/jest-dom/vitest";

// jsdom does not implement Element.scrollTo; the Q&A chat calls it in an effect.
if (!Element.prototype.scrollTo) {
  Element.prototype.scrollTo = () => {};
}
