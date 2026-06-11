/* WorldBox Boops — dialogue. Fully offline + automated (no server, no AI):
   responses are templated from a Boop's evolution stage, mood, and personality,
   with light keyword matching on what the user types. Humans speak in full
   sentences; Boops mostly boop. Used by the Talk tab and ambient speech bubbles. */
(function (WB) {
  "use strict";

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }
  // Deterministic-ish rng seeded by the Boop so a given Boop "sounds" consistent
  // within a beat but still varies. Falls back to Math.random.
  function rngFor() {
    return Math.random();
  }

  // ---- ambient one-liners that float over a Boop's head ----
  var AMBIENT = {
    0: ["boop", "boop?", "boop!", "bo-op", "🌸", "♪", "…boop", "beep"],
    1: ["boop boop", "hi!", "ooh", "🌱", "wai—", "hehe", "snf snf"],
    2: ["nice day", "hungry…", "look!", "friend?", "let's go", "cozy", "hmm"],
    3: ["the light is kind today", "I think I'll plant something", "good to be alive",
        "anyone seen the others?", "I remember being small", "the stars feel close"],
  };
  var AMBIENT_MOOD = {
    sleepy: ["yawn…", "so sleepy", "zzz", "five more minutes"],
    hungry: ["food?", "tummy rumble", "need a flower", "snack time?"],
    playful: ["tag!", "wheee", "catch me", "hehehe"],
    content: ["ahh, nice", "happy", "this is good", "♥"],
    scared: ["eep!", "run!", "what was that?!", "hide!", "!!"],
    awed: ["whoa…", "the sky…", "✦", "so big", "pretty…"],
    social: ["hello friends", "what's new?", "come sit", "nice evening", "together"],
  };

  function ambient(b) {
    var pools = AMBIENT[b.evo] || AMBIENT[0];
    var moodPool = AMBIENT_MOOD[b.mood];
    // Occasionally surface a memory as ambient dialogue (only if cooled down)
    if (b.evo >= 2 && b.memCd !== undefined && b.memCd <= 0) {
      var mem = topMem(b);
      if (mem && Math.random() < 0.15) {
        b.memCd = 22 + Math.random() * 18; // cooldown before repeating
        return b.evo >= 3 ? "\"" + mem.text + "\"" : mem.text + "…";
      }
    }
    if (moodPool && Math.random() < 0.5) return pick(rngFor, moodPool);
    if (b.god && Math.random() < 0.25) return pick(rngFor, ["✦", "be well", "grow", "bloom"]);
    // Returned Boops say mysterious things
    if (b.returned && b.returnGlow > 0 && Math.random() < 0.3) {
      return pick(rngFor, ["…the lights", "so many stars", "they brought me back", "what was that?"]);
    }
    return pick(rngFor, pools);
  }

  // ---- greeting when the Talk tab opens ----
  function greet(b) {
    if (b.god) return "✦ I feel the whole island breathing. Hello, sky.";
    switch (b.evo) {
      case 0: return "boop! boop boop :)";
      case 1: return "oh — hi hi! a big voice!";
      case 2: return "hello there. nice of you to visit.";
      default: return "Hello. It's strange and lovely to be spoken to. I'm " + b.name + ".";
    }
  }

  // Return the highest-importance memory, or null (safe even if WB.boops is missing).
  function topMem(b) {
    if (!b.memory || !b.memory.length) return null;
    if (WB.boops && WB.boops.topMemory) return WB.boops.topMemory(b);
    var best = b.memory[0];
    for (var i = 1; i < b.memory.length; i++) {
      if (b.memory[i].importance > best.importance) best = b.memory[i];
    }
    return best;
  }

  function hiddenState(b) {
    return b && b.hiddenState ? b.hiddenState : "NORMAL";
  }

  function isDenied(b) {
    return hiddenState(b) === "DENIED";
  }

  function isGlassLinked(b) {
    return hiddenState(b) === "GLASS_LINKED";
  }

  // ---- reply to user text ----
  function reply(b, text) {
    var t = (text || "").toLowerCase().trim();
    var human = b.evo >= 3;
    var folk = b.evo === 2;
    var denied = isDenied(b);
    var glass = isGlassLinked(b);

    function r(arr) {
      return pick(rngFor, arr);
    }

    // keyword hooks
    if (/\b(hi|hey|hello|yo|hiya)\b/.test(t)) {
      return human ? r(["Hello again.", "Hi! Good to see you.", "Oh, hello."])
        : folk ? r(["hi hi!", "hello!", "oh, hey!"])
        : r(["boop!", "boop boop!", "beep :)"]);
    }
    if (/\b(name|who are you|what.*called)\b/.test(t)) {
      return human ? "I'm " + b.name + ". A " + b.persona + " sort, they say."
        : folk ? "me? I'm " + b.name + "!"
        : "boop! (" + b.name + ")";
    }
    if (/\b(how are you|how.*feel|you ok|you okay)\b/.test(t)) {
      var m = b.mood;
      return human ? "Honestly? " + (m === "hungry" ? "a little hungry, but alright." : m === "sleepy" ? "sleepy, but content." : "I feel " + m + ".")
        : folk ? "feeling " + m + "!"
        : (m === "hungry" ? "boop… (hungry)" : "boop boop! (" + m + ")");
    }
    if (/\b(food|eat|hungry|flower|berry|berries)\b/.test(t)) {
      return human ? "The boopflowers are best when they glow. Plant me some?"
        : folk ? "ooh, flowers? yes please!"
        : "boop!! 🌸";
    }
    if (/\b(love|like you|friend|hug|cute)\b/.test(t)) {
      if (human && b.friends && b.friends.length > 0) {
        return "I have people I'd call friends. " + b.friends[0].name + ", for one.";
      }
      return human ? "That's kind. We look out for each other here."
        : folk ? "friends! :)"
        : "boop ♥";
    }
    if (/\b(friends|who do you know|who.*know|know anyone)\b/.test(t)) {
      if (b.friends && b.friends.length > 0) {
        var names = b.friends.map(function(f) { return f.name; }).join(", ");
        return human ? "I'd call " + names + " a friend." :
               folk  ? "my friends: " + names + "!" :
               "boop! (" + names + ")";
      }
      return human ? "Still finding my people. Ask me again later."
        : folk ? "not yet… soon!" : "boop? (alone)";
    }
    if (/\b(remember|what happened|tell me|story|memory|memories)\b/.test(t)) {
      if (glass) {
        return human ? "It isn't just missing. It touched the edge and left a mark."
          : folk ? "the glass remembers."
          : "boop… (tap)";
      }
      if (denied) {
        return human ? "I know you saw something, but it isn't in the record. I can't prove it now."
          : folk ? "hmm... I can't find that part."
          : "boop? (blank page)";
      }
      var mem = topMem(b);
      if (mem) {
        return human ? "I remember — " + mem.text + "." :
               folk  ? "once… " + mem.text + "!" :
               "boop! (" + mem.text + ")";
      }
      return human ? "Nothing clear yet. I'm still new here."
        : folk ? "hmm… nothing yet!" : "boop? (blank)";
    }
    if (/\b(abduct|alien|light|ufo|beam|taken|stars|space)\b/.test(t)) {
      if (glass) {
        return human ? "The last one didn't just vanish. It reached for the glass."
          : folk ? "I saw it tap the glass."
          : "tap.";
      }
      if (denied) {
        return human ? "There was a gap. The shape of it is still there, but the details won't stay."
          : folk ? "I know there was something. It keeps slipping away."
          : "boop…? (missing)";
      }
      var abMem = null;
      if (b.memory) for (var mi = 0; mi < b.memory.length; mi++) {
        if (b.memory[mi].type === "abducted") { abMem = b.memory[mi]; break; }
      }
      if (b.returned && abMem) {
        return human ? "Yes. There were lights — so many lights. Cold, but not unkind. I came back different, I think."
          : folk ? "the lights… they took me. and brought me back!"
          : "boop! (✦✦✦)";
      }
      var witMem = null;
      if (b.memory) for (var wi = 0; wi < b.memory.length; wi++) {
        if (b.memory[wi].type === "witnessed") { witMem = b.memory[wi]; break; }
      }
      if (witMem) {
        return human ? "I saw it happen to " + (witMem.who || "someone") + ". The light came down and took them. I couldn't do anything."
          : folk ? "I saw " + (witMem.who || "them") + " get taken!"
          : "boop!! (scared)";
      }
      return human ? "I've heard the stories. The lights in the sky."
        : folk ? "lights? where??" : "boop?? (…)";
    }
    if (/\b(play|game|fun|dance)\b/.test(t)) {
      return human ? "Ha — I still chase the light sometimes. Want to watch?"
        : folk ? "play play play!"
        : "boop! *wiggles*";
    }
    if (/\b(god|power|magic|bless|sky|chosen)\b/.test(t)) {
      return b.god ? "The gift isn't mine to keep — I just help things grow while I'm here."
        : human ? "You mean the touched one? They make the flowers bloom. They won't last forever, though."
        : "boop…? (✦)";
    }
    if (/\b(log|record|rewind|proof|evidence|what did i see|did i see|missing)\b/.test(t)) {
      if (denied) {
        return human ? "The log is wrong, or maybe I'm wrong. Either way, the page is missing."
          : folk ? "not in the log…"
          : "boop? (not recorded)";
      }
      if (b.hiddenState === "WITNESS" || b.hiddenState === "CARRIER" || b.hiddenState === "DISTORTED") {
        return human ? "I can't line the pieces up anymore. Something moved when I wasn't looking."
          : folk ? "the pieces feel mixed up."
          : "boop…?";
      }
    }
    if (/\b(sad|lonely|help|scared|afraid)\b/.test(t)) {
      if (glass) {
        return human ? "Stay calm. If it can touch the glass, it can also learn where you are."
          : folk ? "the glass is close."
          : "boop…";
      }
      return human ? "Stay a while. The night passes and the aurora always comes back."
        : folk ? "aw. here, stay with me."
        : "boop. (*pats*)";
    }
    if (/\b(bye|goodbye|see ya|later|night)\b/.test(t)) {
      return human ? "Be well, sky. Come back at dawn." : folk ? "bye bye!" : "boop~ 👋";
    }
    if (/\b(evolve|grow|human|change|become)\b/.test(t)) {
      return human ? "I used to be a little round thing. The world grew, and so did we."
        : folk ? "I'm getting bigger every day!"
        : "boop? (^o^)";
    }

    // no keyword → mood/evo flavored default, occasionally referencing memory
    if (human) {
      var fallbackMem = topMem(b);
      if (fallbackMem && Math.random() < 0.3) {
        return r(["I keep thinking about — " + fallbackMem.text + ".",
                  "Lately I find myself dwelling on: " + fallbackMem.text + ".",
                  "Strange. Something about '" + fallbackMem.text + "' stays with me."]);
      }
      return r([
        "Mm. " + (b.mood === "sleepy" ? "Forgive me, I'm half asleep." : "Tell me more."),
        "The island's been " + b.mood + " today.",
        "I don't always have words, but I'm listening.",
        "Funny — I was just thinking about that.",
      ]);
    }
    if (folk) return r(["boop? hmm.", "ooh, okay!", "I think I get it!", "hehe"]);
    if (b.evo === 1) return r(["boop boop?", "ooh!", "hi!", "*tilts*"]);
    return r(["boop?", "boop boop.", "beep!", "…boop", "🌸"]);
  }

  WB.dialogue = { greet: greet, reply: reply, ambient: ambient };
})((window.WB = window.WB || {}));
