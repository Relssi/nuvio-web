import test from "node:test";
import assert from "node:assert/strict";
import { morphChildren } from "./domMorph.js";

// A tiny stand-in for the DOM: enough for the morph's own needs.
class Node_ {
  constructor(name, attrs = {}, children = [], text = null) {
    this.nodeName = name;
    this.nodeType = text === null ? 1 : 3;
    this.nodeValue = text;
    this.attrs = { ...attrs };
    this.childNodes = children;
    this.children = children;
    children.forEach((c) => (c.parent = this));
    this.removed = false;
    this.replaced = 0;
  }
  get attributes() {
    return Object.entries(this.attrs).map(([name, value]) => ({ name, value }));
  }
  hasAttribute(n) {
    return n in this.attrs;
  }
  getAttribute(n) {
    return this.attrs[n];
  }
  setAttribute(n, v) {
    this.attrs[n] = String(v);
  }
  removeAttribute(n) {
    delete this.attrs[n];
  }
  get outerHTML() {
    if (this.nodeType === 3) return undefined;
    return JSON.stringify([
      this.nodeName,
      this.attrs,
      this.childNodes.map((c) => c.outerHTML ?? c.nodeValue)
    ]);
  }
  cloneNode() {
    return new Node_(
      this.nodeName,
      this.attrs,
      this.childNodes.map((c) => c.cloneNode()),
      this.nodeType === 3 ? this.nodeValue : null
    );
  }
  remove() {
    this.parent.childNodes.splice(this.parent.childNodes.indexOf(this), 1);
  }
  replaceWith(n) {
    this.parent.childNodes[this.parent.childNodes.indexOf(this)] = n;
    n.parent = this.parent;
  }
  appendChild(n) {
    this.childNodes.push(n);
    n.parent = this;
  }
}
const el = (name, attrs, ...children) => new Node_(name, attrs, children);
const text = (t) => new Node_("#text", {}, [], t);

test("only what changed is touched; unchanged nodes stay the same objects (B229)", () => {
  const header = el("div", { class: "h" }, text("Qualidade"));
  const card = el("div", { class: "c" }, text("A"));
  const target = el("div", {}, header, card);
  const source = el(
    "div",
    {},
    el("div", { class: "h" }, text("Qualidade")),
    el("div", { class: "c" }, text("B"))
  );
  morphChildren(target, source);
  assert.equal(target.childNodes[0], header, "header untouched");
  assert.equal(target.childNodes[1], card, "card updated in place");
  assert.equal(card.childNodes[0].nodeValue, "B");
});

test("attributes follow the new markup and extra nodes come and go", () => {
  const filters = el("div", { class: "f", "data-seg-moved": "" });
  const target = el("div", {}, filters);
  const source = el("div", {}, el("div", { class: "f", style: "--i:2" }), el("p", {}));
  morphChildren(target, source);
  assert.equal(target.childNodes[0], filters);
  assert.equal(filters.hasAttribute("data-seg-moved"), false);
  assert.equal(filters.getAttribute("style"), "--i:2");
  assert.equal(target.childNodes.length, 2);
  morphChildren(target, el("div", {}, el("div", { class: "f", style: "--i:2" })));
  assert.equal(target.childNodes.length, 1);
});
