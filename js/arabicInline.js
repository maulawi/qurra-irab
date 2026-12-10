/* ==========================================================================
   QURRA I'rab — inline Arabic in English/Malay text (QIArabicInline)

   Explanatory text (concept, rule, word notes, exercise questions and
   explanations) is English or Malay with Arabic words, phrases and example
   sentences quoted inside it. append(node, text) writes such a string into
   node as plain text, wrapping every run of Arabic script in

     <span class="qi-arabic-inline" lang="ar" dir="rtl">…</span>

   so each Arabic example is announced as Arabic, laid out right-to-left and
   isolated from the surrounding left-to-right sentence, while the sentence
   itself stays LTR. A run is one or more Arabic words separated only by
   whitespace, so a whole quoted phrase stays together in its own reading
   order. Nothing is ever parsed as HTML: every piece is a text node. The
   text itself is never changed.
   ========================================================================== */

(function (global) {
  "use strict";

  // Arabic, Arabic Supplement, Arabic Extended-A, Presentation Forms A/B
  // (letters, harakat, Arabic punctuation such as ، ؛ ؟ and tatweel).
  var AR = "؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿";
  var RUN = new RegExp("[" + AR + "]+(?:\\s+[" + AR + "]+)*", "g");

  // [{ text, arabic }] in order; concatenating the texts gives the input back.
  function split(text) {
    var parts = [];
    var str = text == null ? "" : String(text);
    var last = 0;
    var m;
    RUN.lastIndex = 0;
    while ((m = RUN.exec(str))) {
      if (m.index > last) parts.push({ text: str.slice(last, m.index), arabic: false });
      parts.push({ text: m[0], arabic: true });
      last = m.index + m[0].length;
    }
    if (last < str.length) parts.push({ text: str.slice(last), arabic: false });
    return parts;
  }

  function append(node, text) {
    var doc = node.ownerDocument || global.document;
    split(text).forEach(function (part) {
      if (!part.arabic) {
        node.appendChild(doc.createTextNode(part.text));
        return;
      }
      var span = doc.createElement("span");
      span.className = "qi-arabic-inline";
      span.setAttribute("lang", "ar");
      span.setAttribute("dir", "rtl");
      span.textContent = part.text;
      node.appendChild(span);
    });
    return node;
  }

  global.QIArabicInline = { split: split, append: append };

})(window);
