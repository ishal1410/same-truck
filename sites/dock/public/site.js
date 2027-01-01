// Mounts the assistant inside the page: the template of the agentify-website skill, with the dock's greeting and dialogs.
import { App } from "./js/app.js";
import { hear } from "./js/ask.js";
import { CANCEL_REASONS } from "./js/ride-words.js";
import { SAMPLE_SHOPS } from "./js/sample.js";
import { all, DAYS } from "./js/words.js";
import { chatAccess } from "./look/chat-access.js";
import { careForChat } from "./look/chat-care.js";
import { asStart, CHECKS } from "./site-actions.js";

/**
 * Boots the browser runtime in the page's assistant section.
 *
 * It points the runtime at this folder, so the manifest, network and actions load from
 * the same place as the page. Before each irreversible action, it shows its own
 * confirmation dialog, written for the visitor.
 */
export class AssistantMount {
  /**
   * The first chat message once the visitor has a key: what the assistant can do here.
   */
  static GREETING = "Hello. I can find stores near your town, work out what sharing a truck costs, and start a ride. I can also ask a sample shop's own site what no form asks, such as who lifts the cases, and a site of another team which foods were recalled.";

  /**
   * What each action did, for the line under every answer.
   */
  static DOES = {
    find_neighbors: "the stores", work_out_cost: "the cost", get_ride: "this ride", get_letter: "the letter", read_house_rules: "the ride on this page",
    start_ride: "started a ride", seal_limits: "sealed your limits", approve_deal: "said yes for you", cancel_ride: "called it off",
  };

  /**
   * The words of the dialog that asks before each action that cannot be undone.
   */
  static DIALOGS = {
    start_ride: {
      title: "Start this ride?",
      sentence: "It opens on this page. Nobody has to agree to anything yet.",
      confirm: "Start the ride",
      decline: "Do not start",
    },
    seal_limits: {
      title: "Seal these limits?",
      sentence: "The dock's program reads them now and when the deal is worked out. In between they are locked. You cannot change them in this ride.",
      confirm: "Seal my limits",
      decline: "Not yet",
    },
    approve_deal: {
      title: "Say yes to this deal?",
      sentence: "It counts once everyone in it has said yes. The dock itself orders nothing.",
      confirm: "Say yes",
      decline: "Not yet",
    },
    cancel_ride: {
      title: "Call it off?",
      sentence: "This cannot be undone.",
      confirm: "Call it off",
      decline: "Keep it",
    },
  };

  /**
   * Boot the runtime and report the result in the status line.
   *
   * :return: The runtime engine, or null when boot failed.
   */
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    status.textContent = "Connecting the assistant. You can use the page without it.";
    try {
      // Load the runtime here, so a missing or broken runtime is reported too.
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      AssistantMount.defaultConsent = booted.engine.onConsent;
      booted.engine.onConsent = AssistantMount.consent;
      chatAccess();
      careForChat(booted.engine, { dock: `${siteBase}same_truck`, foods: { site: "%RECALLS%/", note: "A new recall can be missing from this list, so also ask the shop that places your order. For most meat and poultry, ask the USDA." }, does: AssistantMount.DOES, reader: ["rules_reader", "recall_reader"], onPoints: hear });
      // js/ask.js puts a pressed question into the message box, which is there now.
      document.querySelector("#questions")?.removeAttribute("hidden");
      const needsKey = AssistantMount.needsKey(booted.engine);
      status.textContent = needsKey
        ? "Assistant needs your AI provider key. Add it in AI model settings below."
        : "Assistant connected to this page.";
      if (!needsKey) {
        AssistantMount.greet();
      }
      return booted.engine;
    } catch (error) {
      // The page must keep working without the assistant.
      status.textContent = "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  /**
   * Tell whether the chat needs the visitor's key before it can answer. This is the same
   * test as the runtime's "API key required" badge in runtime/ui.js.
   *
   * :param engine: The runtime's engine.
   * :return: True when the site uses a real model, does not pay for it, and has no key.
   */
  static needsKey(engine) {
    return !engine.mockLLM
      && !engine.publisherFundedLLM
      && (!engine.byokKey || engine.byokKey === "demo");
  }

  /**
   * Replace the runtime's general first chat message with GREETING. "New chat" keeps the
   * first message, so the greeting stays for the whole visit.
   */
  static greet() {
    const first = document.querySelector("#ns-msgs .ns-msg.bot");
    if (first) {
      first.textContent = AssistantMount.GREETING;
    }
  }

  /**
   * Ask the visitor to confirm actions before they run. One of this page's actions listed
   * in DIALOGS gets this page's dialog. Anything else, such as a partner site's action,
   * gets the runtime's own dialog.
   *
   * :param items: The actions waiting for confirmation, each with action, origin, effect
   *   and arguments.
   * :return: True when the visitor confirms.
   * :raises Error: The site's reason, when its own check refuses the action, or when a
   *   chat form bundles one of this page's DIALOGS actions with other actions.
   */
  static async review(items) {
    let confirmed = false;
    const pageOrigin = new URL(document.URL).origin;
    // This page's dialog shows one action with its details and runs the site's own check.
    // A chat form that bundles such an action with others would skip both, so nothing
    // runs.
    if (items.length > 1) {
      for (const item of items) {
        if (item.origin === pageOrigin && Object.hasOwn(AssistantMount.DIALOGS, item.action)) {
          throw new Error(`Nothing ran. "${AssistantMount.DIALOGS[item.action].confirm}" needs its own confirmation, so ask the assistant to do that on its own.`);
        }
      }
    }
    // A partner's action can have the same name as one of this page's. It gets the
    // runtime's dialog, which names the partner's origin, and this page's check never runs.
    const own = items.length === 1 && items[0].origin === pageOrigin;
    if (own && Object.hasOwn(AssistantMount.DIALOGS, items[0].action)) {
      const content = AssistantMount.dialogContent(items[0]);
      if (content.refusal) {
        // A dialog would offer a button that cannot work. The runtime runs nothing
        // and gives the agent this reason as an "Error from tool" message.
        throw new Error(content.refusal);
      }
      confirmed = await new Promise(AssistantMount.openDialog.bind(null, content));
    } else {
      confirmed = await AssistantMount.defaultReview(items);
    }
    AssistantMount.keepFocusInChat();
    return confirmed;
  }

  /**
   * Ask the visitor, with the runtime's consent card, whether to contact a partner site.
   * Focus the card while it waits, then put focus back in the chat.
   *
   * :param info: What the card shows, such as the partner's label and host and the request.
   * :return: The card's answer, unchanged: "allow" or "decline". The runtime
   *   declines the call when this returns anything else.
   */
  static async consent(info) {
    // defaultConsent() adds the card at once. The card has no role, and the stylesheet
    // hides the status line while it waits, so name the card and focus its title.
    const answer = AssistantMount.defaultConsent(info);
    AssistantMount.focusConsentCard();
    AssistantMount.showWholeRequest(info.requestText);
    AssistantMount.askEveryTime();
    const decision = await answer;
    // Answering the card removes its buttons, so focus may fall to the page body.
    AssistantMount.keepFocusInChat();
    return decision;
  }

  /**
   * Put the whole request on the newest consent card. The runtime shows its first 140
   * characters, while the partner gets all of it.
   *
   * :param request: What the agent wants to ask the partner site.
   */
  static showWholeRequest(request) {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const shown = cards[cards.length - 1]?.querySelector(".ns-consent-req");
    if (shown) {
      shown.textContent = `“${request}”`;
    }
  }

  /**
   * Take "Always allow" off the newest consent card. After it, later questions would go to
   * that site without a card, whatever the agents put into them.
   */
  static askEveryTime() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    cards[cards.length - 1]?.querySelector('[data-d="always"]')?.remove();
  }

  /**
   * Name the newest consent card after its title, for screen readers. Move focus to that
   * title when focus is in the chat or on the page body, not from the page's own form.
   */
  static focusConsentCard() {
    const cards = document.querySelectorAll("#ns-msgs .ns-consent");
    const card = cards[cards.length - 1];
    const title = card ? card.querySelector(".ns-consent-title") : null;
    if (!title) {
      return;
    }
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", title.textContent);
    // A visitor typing in the page's own form keeps focus, and their keystrokes.
    const active = document.activeElement;
    if (active && active !== document.body && !active.closest("#agent-app")) {
      return;
    }
    // tabIndex -1 lets the title take focus. Enter cannot activate a title, so a stray
    // Enter answers nothing.
    title.tabIndex = -1;
    title.focus();
  }

  /**
   * Work out what the dialog says for one action: its words from DIALOGS, the readable
   * details and the exact call. This is plain data, so tests can check it.
   *
   * :param item: An action waiting for confirmation, with action, origin, effect and
   *   arguments.
   * :return: The title, sentence, button labels, details, exact call text and the
   *   site's refusal, if any.
   */
  static dialogContent(item) {
    let details = {};
    try {
      details = AssistantMount.reviewDetails(item.action, item.arguments) || {};
    } catch (error) {
      // The dialog then opens the exact call, and the visitor decides.
      console.error("Could not add details to the confirmation dialog", error);
    }
    return {
      ...AssistantMount.DIALOGS[item.action],
      details: details,
      refusal: details.refusal,
      exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
    };
  }

  /**
   * Readable details for the dialog, with the visitor's own numbers. They stay in this dialog: no agent gets them.
   *
   * :param action: One of the actions in DIALOGS.
   * :param args: The call's arguments.
   * :return: Labels and values, as an object or a list of pairs, or {refusal} when the page would refuse the call.
   */
  static reviewDetails(action, args) {
    const checked = CHECKS[action](args);
    if (!checked.ok) {
      return { refusal: checked.reason };
    }
    return AssistantMount.DETAILS[action](args, App.page.rideState(), checked);
  }

  static DETAILS = {
    start_ride(args, { ok }) {
      const { kind, as, me, shops } = asStart(args);
      const keeps = { "For how long": "At most 74 days. Sealed limits: at most 7 days. After that a locked copy can stay in Cloudflare's backup for 30 days." };
      const open = ok ? { "The ride on this page": 'It goes on, under "Rides in this browser".' } : {};
      if (kind === "sample") {
        const names = (picked) => all(SAMPLE_SHOPS.filter(picked).map(({ name }) => name));
        return {
          "You play": names(({ id }) => id === as),
          "The dock plays": names(({ id }) => id !== as),
          "The dock stores": "The ride, and your limits once you seal them.",
          ...keeps, ...open,
        };
      }
      const [truckStop, smallShop] = shops.map(({ name, town, ...shop }) => ({ ...shop, name: name.trim(), town: town.trim() }));
      const days = Object.keys(DAYS).filter((day) => truckStop.truckDays.includes(day)).map((day) => DAYS[day]);
      return {
        "Small shop": `${smallShop.name} in ${smallShop.town}`,
        "The truck stops at": `${truckStop.name} in ${truckStop.town}, on ${all(days)}`,
        "Between them": `${args.roadMiles} ${args.roadMiles === 1 ? "mile" : "miles"} by road, one way`,
        "You answer for": [truckStop, smallShop].find(({ id }) => id === me).name,
        "The dock stores": "All of this, your limits once you seal them, and your house rules if you write any. Everyone with a link to this ride can read the names, towns, days and miles.",
        ...keeps, ...open,
      };
    },
    seal_limits(args, { you, sample }, { numbers, warning, houseRules }) {
      const before = [
        ...(warning ? [`No deal on the list can ever fit these limits. ${warning}`] : []),
        ...(sample ? [] : ["Seal only if you know the other shops. Whoever sent the links can answer for them."]),
      ];
      const open = sample ? "" : houseRules.trim();
      return {
        "Your shop": you, ...Object.fromEntries(numbers),
        ...(open ? { "Not sealed: your house rules": open, "Who reads them": "The shops in your deal, and an AI when one of you has it compare them. The dock keeps them at most 74 days." } : {}),
        ...(before.length ? { "Before you seal": before.join(" ") } : {}),
      };
    },
    approve_deal(args, { deal }) {
      const { when, where, lines, terms, note } = App.page.slip();
      // A list, because a shop may be called like one of the labels.
      return [
        ["When", when],
        ["Where", where],
        ...lines,
        ...(note ? [["By your own numbers", note]] : []),
        ...(deal.lasts === false ? [["This deal may not last", "Some shops could all do better with another deal on the list."]] : []),
        ...terms,
      ];
    },
    cancel_ride({ reason }, { you, status, deal }) {
      const terms = deal?.terms;
      const what = terms ? `The deal for ${DAYS[terms.day]} ${terms.window} at ${terms.truckStopsAt}` : "The deal";
      return {
        "Your shop": you,
        "What ends": deal ? what : "This ride, for every shop in it",
        "The other shops read": CANCEL_REASONS[reason],
        ...(status === "agreed" ? { "If the order has gone in": "Each shop pays for what it ordered." } : {}),
      };
    },
  };

  /**
   * Open the confirmation dialog: a question, a plain sentence, the readable details,
   * the exact call under "Technical details", and two buttons.
   *
   * :param content: What the dialog says, from dialogContent().
   * :param resolve: Receives true when the visitor confirms, and false otherwise.
   */
  static openDialog(content, resolve) {
    const dialog = document.createElement("dialog");
    dialog.className = "assistant-review";
    dialog.setAttribute("aria-labelledby", "assistant-review-title");
    const heading = document.createElement("h2");
    heading.id = "assistant-review-title";
    heading.textContent = content.title;
    // Start on the heading, which Enter cannot activate, so a stray Enter confirms nothing.
    heading.tabIndex = -1;
    heading.autofocus = true;
    const sentence = document.createElement("p");
    sentence.textContent = content.sentence;
    dialog.append(heading, sentence);
    const exact = document.createElement("details");
    const exactLabel = document.createElement("summary");
    exactLabel.textContent = "Technical details";
    const exactText = document.createElement("pre");
    exactText.textContent = content.exact;
    exact.append(exactLabel, exactText);
    const entries = Array.isArray(content.details) ? content.details : Object.entries(content.details);
    if (entries.length) {
      const list = document.createElement("dl");
      for (const [label, value] of entries) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      dialog.append(list);
    } else {
      // Without readable details, open the exact call, so the visitor still sees it.
      exact.open = true;
    }
    const confirmButton = document.createElement("button");
    confirmButton.textContent = content.confirm;
    confirmButton.addEventListener("click", dialog.close.bind(dialog, "confirm"));
    const declineButton = document.createElement("button");
    declineButton.className = "assistant-decline";
    declineButton.textContent = content.decline;
    declineButton.addEventListener("click", dialog.close.bind(dialog, "decline"));
    // Escape also closes the dialog, without "confirm".
    dialog.addEventListener("close", AssistantMount.finishDialog.bind(null, dialog, resolve));
    dialog.append(exact, confirmButton, declineButton);
    document.body.append(dialog);
    dialog.showModal();
  }

  /**
   * Remove the closed dialog and report the visitor's choice.
   *
   * :param dialog: The dialog that just closed.
   * :param resolve: Receives true when the visitor pressed the confirm button.
   */
  static finishDialog(dialog, resolve) {
    dialog.remove();
    resolve(dialog.returnValue === "confirm");
  }

  /**
   * Put focus back in the chat input when a dialog or the consent card left it on the
   * page body. A chat form disables its controls when it is sent, so focus can fall to
   * the body, and the next Tab would start at the top of the page.
   */
  static keepFocusInChat() {
    if (document.activeElement === document.body || document.activeElement === null) {
      document.querySelector("#ns-input")?.focus();
    }
  }
}

// Boot only in a browser. Node tests import this file to check the dialog's words.
if (typeof window !== "undefined") {
  await AssistantMount.start();
}
