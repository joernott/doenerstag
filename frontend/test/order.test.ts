// The order page and the order overview.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatDateTime } from "../src/format";
import { orderPage } from "../src/pages/order";
import { ordersPage } from "../src/pages/orders";
import { createOrderPage } from "../src/pages/ordercreate";
import type { App } from "../src/app";
import { mountApp, referenceStubs, settle, stubServer } from "./helpers";

const restaurant = {
  id: "r1",
  name: "Pinar Kebap",
  logo_image_id: null,
  currency_code: "CHF",
  min_order_value_cents: 2000,
  delivery_fee_cents: 350,
  notes: "",
  contacts: [
    {
      id: "c1",
      contact_type_id: "ct-phone",
      contact_type_code: "phone",
      render_as: "tel",
      value: "+41 44 123 45 67",
      label: "",
      sort_order: 10,
    },
    {
      id: "c2",
      contact_type_id: "ct-address",
      contact_type_code: "address",
      render_as: "address",
      value: "Bahnhofstrasse 1, 8001 Zürich",
      label: "",
      sort_order: 20,
    },
    {
      id: "c3",
      contact_type_id: "ct-other",
      contact_type_code: "other",
      render_as: "text",
      value: "ring twice",
      label: "Doorbell",
      sort_order: 30,
    },
  ],
  opening_hours: [{ id: "h1", day_of_week: 1, start: "11:00", end: "14:00", crosses_midnight: false }],
};

const menuItem = {
  id: "m1",
  category_id: "cat1",
  external_id: "12",
  name: "Döner Kebap",
  description: "Mit allem",
  image_id: null,
  price_cents: 950,
  available: true,
  tags: [{ id: "tag-vegan", code: "vegan", name: "vegan", sort_order: 10 }],
  allergens: [{ id: "al-gluten", code: "gluten", reference: "1", sort_order: 1 }],
  additives: [],
  modifications: [
    { id: "mod1", name: "Extra scharf", price_delta_cents: 0, sort_order: 10 },
    { id: "mod2", name: "Mit Käse", price_delta_cents: 100, sort_order: 20 },
  ],
};

/** An hour from now, so the order is open. */
function soon(hours: number): string {
  return new Date(Date.now() + hours * 3600 * 1000).toISOString();
}

function header(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "o1",
    title: "Pinar Kebap — 12:30",
    restaurant_id: "r1",
    restaurant_name: "Pinar Kebap",
    restaurant_logo_image_id: null,
    fulfilment: "pickup",
    fulfilment_at: soon(3),
    deadline_at: soon(2),
    status: "active",
    currency_code: "CHF",
    min_order_value_cents: 2000,
    delivery_fee_cents: 350,
    item_count: 1,
    created_at: soon(-24),
    updated_at: soon(-24),
    ...overrides,
  };
}

const orderItem = {
  id: "i1",
  user_id: "u2",
  user_name: "Alex",
  menu_item_id: "m1",
  quantity: 2,
  item_name: "Döner Kebap",
  unit_price_cents: 950,
  note: "ohne Zwiebeln",
  modifications: [
    { id: "om1", modification_id: "mod2", name: "Mit Käse", price_delta_cents: 100 },
  ],
  line_total_cents: 2100,
  paid: false,
};

function detail(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...header(),
    creator_id: "u1",
    creator_name: "Jo",
    money_collector_id: "u1",
    money_collector_name: "Jo",
    pickup_person_id: null,
    pickup_person_name: "",
    money_collector_drawn: false,
    pickup_person_drawn: false,
    items: [orderItem],
    item_total_cents: 2100,
    unpaid_total_cents: 2100,
    paid_total_cents: 0,
    grand_total_cents: 2450,
    below_minimum: false,
    message_count: 0,
    ...overrides,
  };
}

function orderStubs(order: Record<string, unknown>): Record<string, unknown> {
  return {
    ...referenceStubs,
    "GET /orders/o1": order,
    "GET /restaurants/r1": restaurant,
    "GET /restaurants/r1/categories": { categories: [{ id: "cat1", name: "Kebap", sort_order: 10 }] },
    "GET /restaurants/r1/menu-items": { menu_items: [menuItem] },
    "GET /restaurants/r1/menu-items/m1": menuItem,
    "GET /orders/o1/messages": { messages: [] },
  };
}

/** An EventSource that does nothing, for the pages that are not testing one. */
const silentFactory = (): EventSource =>
  ({ addEventListener: () => {}, close: () => {}, readyState: 1 }) as unknown as EventSource;

function loggedIn(app: App, admin = false): void {
  app.session.set({ id: "u1", name: "jo", display_name: "Jo", is_admin: admin });
}

beforeEach(() => {
  document.body.replaceChildren();
  // A page test that moves the address moves it for the whole file otherwise,
  // and pages read the address when they build their login links.
  history.replaceState(null, "", "/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the order overview", () => {
  it("shows the restaurant and the times, and nothing about the items", async () => {
    stubServer({ ...referenceStubs, "GET /orders": { orders: [header()] } });

    const app = mountApp(() => []);
    const rendered = await ordersPage(app);

    // The title is the tile's link, which is what makes the whole card
    // clickable without nesting one link inside another.
    const link = rendered.querySelector<HTMLAnchorElement>(".tile-link[href='/orders/o1']");
    expect(link?.textContent).toContain("Pinar");

    // The item count, the participant count, the total and the creator all used
    // to be here. A grid of tiles is for choosing between orders, not for
    // reading them, and every one of those is on the order itself.
    expect(rendered.textContent).not.toContain(app.t.t("order.items", { count: 1 }));
    // And an anonymous list names no user and carries no item data anyway
    // (ADR-0011).
    expect(rendered.textContent).not.toContain("Jo");
    expect(rendered.textContent).not.toContain("CHF");
  });

  // Reported against 0.3.1: the tile's title gave the fulfilment time in UTC,
  // because the server formatted it, while every other time on the page was in
  // the browser's zone.
  it("titles a tile with the fulfilment time in the viewer's zone", async () => {
    const when = "2026-09-10T10:30:00Z";
    stubServer({
      ...referenceStubs,
      "GET /orders": { orders: [header({ title: "Pinar Kebap — server time", fulfilment_at: when })] },
    });

    const app = mountApp(() => []);
    const rendered = await ordersPage(app);

    const link = rendered.querySelector<HTMLAnchorElement>(".tile-link[href='/orders/o1']");
    expect(link?.textContent).toContain(`Pinar Kebap — ${formatDateTime(app.language, when)}`);
    expect(link?.textContent).not.toContain("server time");
  });

  it("still says nothing about items or people once logged in", async () => {
    stubServer({
      ...referenceStubs,
      "GET /orders": { orders: [{ ...header(), creator_id: "u1", creator_name: "Jo" }] },
      "GET /orders/o1": detail(),
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await ordersPage(app);

    expect(rendered.textContent).not.toContain("Jo");
    expect(rendered.textContent).not.toContain(app.t.t("order.participants", { count: 1 }));
    expect(rendered.textContent).not.toContain("24.50");
  });

  it("offers the summary to a participant, inside the tile", async () => {
    stubServer({
      ...referenceStubs,
      "GET /orders": { orders: [{ ...header(), creator_id: "u1", creator_name: "Jo" }] },
      "GET /orders/o1": detail(),
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await ordersPage(app);

    const summary = rendered.querySelector(".tile-actions a[href='/orders/o1/summary']");
    expect(summary).not.toBeNull();
  });

  it("keeps the summary from somebody who is not taking part", async () => {
    stubServer({
      ...referenceStubs,
      "GET /orders": { orders: [{ ...header(), creator_id: "u9", creator_name: "Somebody" }] },
      "GET /orders/o1": detail({ creator_id: "u9", money_collector_id: null, items: [] }),
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await ordersPage(app);

    expect(rendered.querySelector("a[href='/orders/o1/summary']")).toBeNull();
  });

  // 19.2: the two people an order names take part in it without ordering
  // anything, and the summary is where the collector ticks lines off and the
  // person fetching the food finds the address.
  it.each([
    ["the money collector", { money_collector_id: "u1" }],
    ["the person fetching the food", { money_collector_id: null, pickup_person_id: "u1" }],
  ])("offers the summary to %s", async (_who, people) => {
    const order = detail({ creator_id: "u9", items: [], ...people });
    stubServer({
      ...orderStubs(order),
      "GET /orders": { orders: [{ ...header(), creator_id: "u9", creator_name: "Somebody" }] },
    });

    const app = mountApp(() => []);
    loggedIn(app);

    const overview = await ordersPage(app);
    expect(overview.querySelector("a[href='/orders/o1/summary']")).not.toBeNull();

    const orderView = await orderPage(app, "o1", { factory: silentFactory });
    await settle();
    expect(orderView.querySelector("a[href='/orders/o1/summary']")).not.toBeNull();
  });

  it("gives the creator a pencil and a bin, and nobody else", async () => {
    const stubs = {
      ...referenceStubs,
      "GET /orders": { orders: [{ ...header(), creator_id: "u1", creator_name: "Jo" }] },
      "GET /orders/o1": detail(),
    };

    stubServer(stubs);
    const mine = mountApp(() => []);
    loggedIn(mine);
    const asCreator = await ordersPage(mine);
    expect(asCreator.querySelector(".tile-actions [aria-label]")).not.toBeNull();
    expect(asCreator.querySelectorAll(".tile-actions .button-icon").length).toBe(2);

    stubServer({
      ...stubs,
      "GET /orders": { orders: [{ ...header(), creator_id: "u9", creator_name: "Somebody" }] },
      "GET /orders/o1": detail({ creator_id: "u9" }),
    });
    const theirs = mountApp(() => []);
    loggedIn(theirs);
    const asStranger = await ordersPage(theirs);
    expect(asStranger.querySelectorAll(".tile-actions .button-icon").length).toBe(0);
  });

  it("offers the creator no pencil once the deadline has passed", async () => {
    stubServer({
      ...referenceStubs,
      "GET /orders": {
        orders: [{ ...header({ deadline_at: soon(-2) }), creator_id: "u1", creator_name: "Jo" }],
      },
      "GET /orders/o1": detail({ deadline_at: soon(-2) }),
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await ordersPage(app);

    // F6.6 makes an expired order read-only for its creator too, so the
    // controls that would change it are not offered at all.
    expect(rendered.querySelectorAll(".tile-actions .button-icon").length).toBe(0);
    // The summary stays: it is what somebody settling up afterwards wants.
    expect(rendered.querySelector("a[href='/orders/o1/summary']")).not.toBeNull();
  });

  it("fades an expired order and says so in words", async () => {
    stubServer({
      ...referenceStubs,
      "GET /orders": { orders: [header({ deadline_at: soon(-2), status: "expired" })] },
    });

    const app = mountApp(() => []);
    const rendered = await ordersPage(app);

    expect(rendered.querySelector(".tile-faded")).not.toBeNull();
    expect(rendered.textContent).toContain(app.t.t("order.status.expired"));
  });
});

describe("creating an order", () => {
  it("refuses a deadline that is not before the fulfilment time", async () => {
    const { calls } = stubServer({
      ...referenceStubs,
      "GET /restaurants": { restaurants: [restaurant] },
      "GET /restaurants/r1": restaurant,
      "POST /orders": { id: "o9" },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await createOrderPage(app);
    await settle();

    const fulfilment = rendered.querySelector<HTMLInputElement>("input[name='fulfilment_at']");
    const deadline = rendered.querySelector<HTMLInputElement>("input[name='deadline_at']");
    if (!fulfilment || !deadline) {
      throw new Error("the form is missing its times");
    }

    fulfilment.value = "2026-09-10T12:00";
    deadline.value = "2026-09-10T13:00";
    deadline.dispatchEvent(new Event("input"));

    expect(rendered.textContent).toContain(app.t.t("order.deadline_before_fulfilment"));
    // And tied to the field it is about (20.27): a screen reader on the
    // deadline hears what is wrong with it.
    expect(deadline.getAttribute("aria-invalid")).toBe("true");
    const describedBy = (deadline.getAttribute("aria-describedby") ?? "").split(" ");
    const message = describedBy
      .map((id) => document.getElementById(id) ?? rendered.querySelector(`#${id}`))
      .find((node) => node?.classList.contains("field-error"));
    expect(message?.textContent).toBe(app.t.t("order.deadline_before_fulfilment"));

    rendered.querySelector("form")?.dispatchEvent(new Event("submit"));
    await settle();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("opens on an hour and two hours from now, and refuses a deadline already past", async () => {
    const { calls } = stubServer({
      ...referenceStubs,
      "GET /restaurants": { restaurants: [restaurant] },
      "GET /restaurants/r1": restaurant,
      "POST /orders": { id: "o9" },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await createOrderPage(app);
    await settle();

    const fulfilment = rendered.querySelector<HTMLInputElement>("input[name='fulfilment_at']");
    const deadline = rendered.querySelector<HTMLInputElement>("input[name='deadline_at']");
    if (!fulfilment || !deadline) {
      throw new Error("the form is missing its times");
    }

    // Within a minute of an hour and two hours out. The form used to open on
    // today at 11:00 and 12:00, which after lunch is a deadline in the past --
    // and an order created with one is closed before it exists.
    const hour = 60 * 60 * 1000;
    const minute = 60 * 1000;
    expect(new Date(deadline.value).getTime() - Date.now()).toBeGreaterThan(hour - minute);
    expect(new Date(deadline.value).getTime() - Date.now()).toBeLessThan(hour + minute);
    expect(new Date(fulfilment.value).getTime() - Date.now()).toBeGreaterThan(2 * hour - minute);
    expect(new Date(fulfilment.value).getTime() - Date.now()).toBeLessThan(2 * hour + minute);

    // And the form says so before the request when the deadline has passed,
    // rather than letting the server answer 1014.
    fulfilment.value = "2020-01-01T12:00";
    deadline.value = "2020-01-01T11:00";
    deadline.dispatchEvent(new Event("input"));

    expect(rendered.textContent).toContain(app.t.t("error.1014"));

    rendered.querySelector("form")?.dispatchEvent(new Event("submit"));
    await settle();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("warns, but does not refuse, when the restaurant is closed then", async () => {
    stubServer({
      ...referenceStubs,
      "GET /restaurants": { restaurants: [restaurant] },
      "GET /restaurants/r1": restaurant,
      "POST /orders": { id: "o9" },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await createOrderPage(app);
    await settle();

    const fulfilment = rendered.querySelector<HTMLInputElement>("input[name='fulfilment_at']");
    const deadline = rendered.querySelector<HTMLInputElement>("input[name='deadline_at']");
    if (!fulfilment || !deadline) {
      throw new Error("the form is missing its times");
    }

    // A Monday at 20:00. The restaurant is open 11:00 to 14:00.
    fulfilment.value = "2026-09-07T20:00";
    deadline.value = "2026-09-07T19:00";
    fulfilment.dispatchEvent(new Event("input"));

    expect(rendered.textContent).toContain(app.t.t("order.outside_hours"));
    // ...and the deadline rule is satisfied, so it is only a warning.
    expect(rendered.textContent).not.toContain(app.t.t("order.deadline_before_fulfilment"));
  });
});

describe("the order page", () => {
  it("titles the page with the fulfilment time in the viewer's zone", async () => {
    const when = "2026-09-10T10:30:00Z";
    stubServer(orderStubs(header({ title: "Pinar Kebap — server time", fulfilment_at: when })));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const expected = `Pinar Kebap — ${formatDateTime(app.language, when)}`;
    const titles = [...rendered.querySelectorAll("h1, .card-title")].map((node) => node.textContent);
    expect(titles).toContain(expected);
    expect(rendered.textContent).not.toContain("server time");
  });

  // Reported from a real order: the address in the restaurant line read
  // "Bahnhofstrasse 1, 8001 Zürich: Bahnhofstrasse 1, 8001 Zürich". An
  // unlabelled contact was printed as "label: value" with the value standing in
  // for the missing label.
  it("prints an unlabelled contact once, and a labelled one as label and value", async () => {
    stubServer(orderStubs(header()));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const line = rendered.querySelector(".restaurant-line");
    const contacts = [...(line?.querySelectorAll(".contact") ?? [])];
    const texts = contacts.map((node) => node.textContent);

    expect(texts).toContain("Bahnhofstrasse 1, 8001 Zürich");
    expect(texts).not.toContain("Bahnhofstrasse 1, 8001 Zürich: Bahnhofstrasse 1, 8001 Zürich");
    // A label is worth showing beside the value when there is one, because
    // "ring twice" alone says nothing about what to ring.
    expect(texts).toContain("Doorbell: ring twice");

    // The address leads to a map, which is the rule contacts.ts states and the
    // order page used to be missing: it had no address case at all.
    const address = contacts.find((node) => node.textContent?.startsWith("Bahnhofstrasse"));
    expect(address?.getAttribute("href")).toContain("google.com/maps");
  });

  /*
   * 18.2 and 18.3: the paid tick on the order page, and a Totals box that
   * splits the order into what is still owed and what has been settled.
   */

  // 18.4: the tick carries a visible "Paid" and sits in front of the price,
  // with the price last, so every amount ends at one edge whether or not the
  // row also has Edit and Delete.
  it("labels the tick and puts it just before the price, which is last", async () => {
    stubServer(orderStubs(detail({ items: [orderItem, { ...orderItem, id: "i2", user_id: "u1", user_name: "Jo" }] })));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const rows = [...rendered.querySelectorAll<HTMLElement>(".order-item")];
    expect(rows.length).toBe(2);
    for (const row of rows) {
      const parts = [...row.children];
      expect(parts.at(-1)?.classList.contains("menu-price")).toBe(true);
      expect(parts.at(-2)?.classList.contains("paid-box")).toBe(true);
      expect(parts.at(-2)?.textContent).toBe(app.t.t("item.paid"));
    }
    // One row is u1's own, with Edit and Delete; they come before the tick.
    const own = rows.find((row) => row.querySelector(".actions"));
    expect(own).toBeDefined();
    const ownParts = [...own!.children];
    expect(ownParts.indexOf(own!.querySelector(".actions")!)).toBeLessThan(
      ownParts.indexOf(own!.querySelector(".paid-box")!),
    );
  });

  it("shows Unpaid, Paid and Total in the Totals box", async () => {
    stubServer(orderStubs(detail({ unpaid_total_cents: 1500, paid_total_cents: 600 })));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const totals = [...rendered.querySelectorAll(".totals dt")].map((dt) => dt.textContent);
    expect(totals).toEqual([
      app.t.t("order.total_unpaid"),
      app.t.t("order.total_paid"),
      app.t.t("order.delivery_fee"),
      app.t.t("order.total"),
    ]);
    const values = [...rendered.querySelectorAll(".totals dd")].map((dd) => dd.textContent);
    expect(values[0]).toContain("15.00");
    expect(values[1]).toContain("6.00");
    // The whole of it, with the delivery fee, which nobody ticks.
    expect(values[3]).toContain("24.50");
  });

  it("puts a paid tick beside each price, live for the people who may use it", async () => {
    stubServer(orderStubs(detail()));

    // u1 opened the order; the item is u2's. The creator may tick it.
    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const box = rendered.querySelector<HTMLInputElement>(".order-item .paid-box input");
    expect(box).not.toBeNull();
    expect(box?.checked).toBe(false);
    expect(box?.disabled).toBe(false);
    expect(box?.getAttribute("aria-label")).toBe(app.t.t("item.paid_for", { item: "Döner Kebap" }));
  });

  it("shows a bystander the tick but does not let them change it", async () => {
    stubServer(orderStubs(detail({ money_collector_id: null })));

    const app = mountApp(() => []);
    app.session.set({ id: "u8", name: "wer", display_name: "Wer", is_admin: false });
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const box = rendered.querySelector<HTMLInputElement>(".order-item .paid-box input");
    expect(box?.disabled).toBe(true);
  });

  // Everything else about an item freezes at the deadline; the tick does not,
  // because the money changes hands when the food arrives.
  it("still offers the tick once the order has closed", async () => {
    stubServer(orderStubs(detail({ deadline_at: soon(-2), fulfilment_at: soon(-1), status: "expired" })));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const box = rendered.querySelector<HTMLInputElement>(".order-item .paid-box input");
    expect(box?.disabled).toBe(false);
    // While the edit and delete buttons are gone, as they always were.
    expect(rendered.querySelector(".order-item .actions")).toBeNull();
  });

  it("updates Unpaid and Paid when the tick is pressed, without a reload", async () => {
    const routes: Record<string, unknown> = {
      ...orderStubs(detail()),
      "PUT /orders/o1/items/i1/paid": { ...orderItem, paid: true },
    };
    const stubs = stubServer(routes);

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const valueOf = (label: string): string | null | undefined => {
      const terms = [...rendered.querySelectorAll(".totals dt")];
      const index = terms.findIndex((dt) => dt.textContent === label);
      return rendered.querySelectorAll(".totals dd")[index]?.textContent;
    };
    expect(valueOf(app.t.t("order.total_unpaid"))).toContain("21.00");
    expect(valueOf(app.t.t("order.total_paid"))).toContain("0.00");

    // What the server answers once the line is settled. The page is not trusted
    // to do the arithmetic; it reads the order again.
    routes["GET /orders/o1"] = detail({
      items: [{ ...orderItem, paid: true }],
      unpaid_total_cents: 0,
      paid_total_cents: 2100,
    });

    const box = rendered.querySelector<HTMLInputElement>(".order-item .paid-box input");
    box!.checked = true;
    box!.dispatchEvent(new Event("change"));
    await settle();

    const put = stubs.calls.find((call) => call.method === "PUT");
    expect(put?.path).toBe("/orders/o1/items/i1/paid");
    expect(put?.body).toEqual({ paid: true });

    expect(valueOf(app.t.t("order.total_unpaid"))).toContain("0.00");
    expect(valueOf(app.t.t("order.total_paid"))).toContain("21.00");
    expect(rendered.querySelector<HTMLInputElement>(".order-item .paid-box input")?.checked).toBe(true);
  });

  /*
   * A dish the kitchen does not make at this order's time is not on this menu.
   *
   * Not greyed out and not behind a filter box: there is nothing to decide
   * about it. The order is for Tuesday and the pasta is a weekend dish. The
   * restaurant page still lists it, because that is the menu.
   */
  it("leaves out what is not served at the order's time", async () => {
    const pasta = {
      ...menuItem,
      id: "m2",
      name: "Spaghetti",
      available_at: false,
    };
    const doener = { ...menuItem, available_at: true };

    const stubs = stubServer({
      ...orderStubs(detail()),
      "GET /restaurants/r1/menu-items": { menu_items: [doener, pasta] },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(rendered.textContent).toContain("Döner Kebap");
    expect(rendered.textContent).not.toContain("Spaghetti");

    // And it asked about the order's fulfilment time rather than about now.
    const asked = stubs.calls.find((call) => call.path.startsWith("/restaurants/r1/menu-items"));
    expect(asked?.path).toContain("at=");
  });

  // The button used to sit beside the price in the row, where the chips could
  // take width from it: a dish with five allergens squeezed it until its label
  // wrapped, and the column of buttons came out three different heights. jsdom
  // has no layout, so what is asserted here is the structure that fixed it --
  // the measurement itself was done in a browser.
  it("puts the price above the add button in a column of their own", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const side = rendered.querySelector(".menu-item .menu-item-side");
    expect(side).not.toBeNull();

    const children = [...(side?.children ?? [])];
    expect(children[0]?.classList.contains("menu-price")).toBe(true);
    // Below it, the pencil (19.4) and the add button on one line, add last so
    // the add buttons still end at the same edge down the column.
    expect(children[1]?.classList.contains("menu-item-buttons")).toBe(true);
    const buttons = [...(children[1]?.children ?? [])];
    expect(buttons.every((control) => control.tagName === "BUTTON")).toBe(true);
    expect(buttons.at(-1)?.textContent).toBe(app.t.t("item.add"));

    // And nothing is left in the row itself to compete with the description.
    expect(rendered.querySelector(".menu-item > .menu-price")).toBeNull();
    expect(rendered.querySelector(".menu-item > button")).toBeNull();
  });

  // 17.7: both jobs are accounts now, so the row shows the joined name.
  it("names the people the order has, and says so when nobody does", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const definitions = rendered.querySelector(".definitions")?.textContent ?? "";
    expect(definitions).toContain(app.t.t("order.money_collector"));
    expect(definitions).toContain(app.t.t("order.pickup_person"));
    // Nobody is fetching the food in the fixture, and the row says so rather
    // than disappearing.
    expect(definitions).toContain(app.t.t("order.nobody"));
  });

  // 17.8 and 19.3: the volunteering buttons, which are deliberately not the
  // creator's. Each is found by its accessible name, which names the job:
  // with both jobs open there are two buttons, both reading "Me!".
  const jobs = [
    { job: "fetching the food", path: "pickup-person", field: "pickup_person", label: "order.pickup_person" },
    { job: "collecting the money", path: "money-collector", field: "money_collector", label: "order.money_collector" },
  ];

  function volunteerButton(app: App, root: HTMLElement, label: string): HTMLButtonElement | null {
    const name = `${app.t.t("order.volunteer")}: ${app.t.t(label)}`;
    return root.querySelector<HTMLButtonElement>(`.order-person button[aria-label='${name}']`);
  }

  it.each(jobs)("offers 'Me!' for $job, and takes the job when pressed", async (job) => {
    const vacant = detail({ [`${job.field}_id`]: null, [`${job.field}_name`]: "" });
    const stubs = stubServer({
      ...orderStubs(vacant),
      [`POST /orders/o1/${job.path}`]: detail({
        [`${job.field}_id`]: "u9",
        [`${job.field}_name`]: "Robin",
      }),
    });

    const app = mountApp(() => []);
    // Somebody who did not open this order: the point of the button.
    app.session.set({ id: "u9", name: "robin", display_name: "Robin", is_admin: false });
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const volunteer = volunteerButton(app, rendered, job.label);
    expect(volunteer?.textContent).toBe(app.t.t("order.volunteer"));

    volunteer?.click();
    await settle();

    expect(stubs.calls.some((call) => call.path === `/orders/o1/${job.path}`)).toBe(true);
  });

  it.each(jobs)("offers nobody the button once somebody is $job", async (job) => {
    stubServer(
      orderStubs(detail({ [`${job.field}_id`]: "u2", [`${job.field}_name`]: "Alex" })),
    );

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(volunteerButton(app, rendered, job.label)).toBeNull();
    expect(rendered.querySelector(".definitions")?.textContent).toContain("Alex");
  });

  // 19.5: the × beside a job somebody has, for that person, the creator and
  // the administrator.
  function releaseButton(app: App, root: HTMLElement, label: string): HTMLButtonElement | null {
    const name = `${app.t.t("order.release")}: ${app.t.t(label)}`;
    return root.querySelector<HTMLButtonElement>(`.order-person button[aria-label='${name}']`);
  }

  it.each(jobs)("lets the person $job take themselves off it", async (job) => {
    const held = detail({ creator_id: "u2", [`${job.field}_id`]: "u9", [`${job.field}_name`]: "Robin" });
    const stubs = stubServer({
      ...orderStubs(held),
      [`DELETE /orders/o1/${job.path}`]: detail({ [`${job.field}_id`]: null, [`${job.field}_name`]: "" }),
    });

    const app = mountApp(() => []);
    app.session.set({ id: "u9", name: "robin", display_name: "Robin", is_admin: false });
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    releaseButton(app, rendered, job.label)?.click();
    await settle();

    expect(
      stubs.calls.some((call) => call.method === "DELETE" && call.path === `/orders/o1/${job.path}`),
    ).toBe(true);
  });

  it.each([
    { who: "the creator", session: { id: "u2", is_admin: false }, shown: true },
    { who: "the administrator", session: { id: "u7", is_admin: true }, shown: true },
    { who: "anybody else", session: { id: "u8", is_admin: false }, shown: false },
  ])("offers the × to $who: $shown", async ({ session, shown }) => {
    stubServer(
      orderStubs(
        detail({
          creator_id: "u2",
          money_collector_id: "u3",
          money_collector_name: "Alex",
          pickup_person_id: "u3",
          pickup_person_name: "Alex",
        }),
      ),
    );

    const app = mountApp(() => []);
    app.session.set({ ...session, name: "x", display_name: "X" });
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    for (const job of jobs) {
      expect(releaseButton(app, rendered, job.label) !== null).toBe(shown);
    }
  });

  it("offers no × on a closed order, which nobody can change", async () => {
    stubServer(orderStubs(detail({ deadline_at: soon(-2), fulfilment_at: soon(-1), status: "expired" })));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(releaseButton(app, rendered, "order.money_collector")).toBeNull();
  });

  it("says beside a name that the job was picked by lot", async () => {
    stubServer(
      orderStubs(
        detail({
          deadline_at: soon(-2),
          fulfilment_at: soon(-1),
          status: "expired",
          pickup_person_id: "u2",
          pickup_person_name: "Alex",
          pickup_person_drawn: true,
        }),
      ),
    );

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    // Alex was drawn; Jo collects the money because Jo said so, and is not
    // marked.
    const marks = [...rendered.querySelectorAll(".order-drawn")];
    expect(marks.length).toBe(1);
    expect(marks[0]?.textContent).toBe(app.t.t("order.drawn"));
    expect(marks[0]?.parentElement?.textContent).toContain("Alex");
  });

  it("offers an anonymous visitor nothing to volunteer for", async () => {
    stubServer(orderStubs(header()));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(rendered.querySelector(".order-person button")).toBeNull();
    // The rows are not there at all: an anonymous caller is told about no
    // person, the creator included (ADR-0011).
    expect(rendered.textContent).not.toContain(app.t.t("order.pickup_person"));
  });
  it("shows an anonymous visitor the count and a way in, and no items", async () => {
    stubServer(orderStubs(header()));

    // The login link carries the page it was pressed on, and the page is only
    // at its own address if the test puts it there.
    history.replaceState(null, "", "/orders/o1");

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(rendered.textContent).toContain(app.t.t("order.items_so_far", { count: 1 }));
    expect(rendered.textContent).toContain(app.t.t("order.anonymous_hint"));
    expect(rendered.querySelector("a[href='/account?next=%2Forders%2Fo1']")).not.toBeNull();
    // The item and the people are absent, not hidden: the API never sent them.
    expect(rendered.textContent).not.toContain("Alex");
    expect(rendered.textContent).not.toContain("ohne Zwiebeln");
  });

  it("groups the items by person and totals each of them", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(rendered.querySelector(".person-name")?.textContent).toContain("Alex");
    expect(rendered.textContent).toContain("ohne Zwiebeln");
    expect(rendered.textContent).toContain("Mit Käse");
    // Two at 9.50 plus a franc of cheese each.
    expect(rendered.querySelector(".person-total")?.textContent).toContain("21.00");
    expect(rendered.textContent).toContain("24.50");
  });

  it("offers edit and delete only on a visitor's own items", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app); // u1, and the item belongs to u2
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const itemButtons = [...(rendered.querySelector(".order-item")?.querySelectorAll("button") ?? [])];
    expect(itemButtons).toHaveLength(0);
  });

  it("lets the creator edit the order and offers the deletion", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app); // u1 is the creator
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const labels = [...rendered.querySelectorAll("button")].map((control) => control.textContent);
    expect(labels).toContain(app.t.t("order.edit"));
    expect(labels).toContain(app.t.t("order.delete"));
  });

  it("takes every editing control away once the deadline has passed", async () => {
    // F6.6: read-only for everyone afterwards, the administrator included.
    stubServer(orderStubs(detail({ deadline_at: soon(-1), status: "expired" })));

    const app = mountApp(() => []);
    loggedIn(app, true);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const labels = [...rendered.querySelectorAll("button")].map((control) => control.textContent);
    expect(labels).not.toContain(app.t.t("order.edit"));
    expect(labels).not.toContain(app.t.t("item.add"));
    expect(rendered.textContent).toContain(app.t.t("order.closed_notice"));
  });

  it("adds an item with its options and a live line total", async () => {
    const { calls } = stubServer({ ...orderStubs(detail()), "POST /orders/o1/items": { id: "i9" } });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const add = [...rendered.querySelectorAll("button")].find(
      (control) => control.textContent === app.t.t("item.add"),
    );
    add?.click();
    await settle();

    const modal = document.querySelector(".modal");
    expect(modal).not.toBeNull();

    const quantity = modal?.querySelector<HTMLInputElement>("input[type='number']");
    if (!quantity) {
      throw new Error("no quantity field");
    }
    quantity.value = "2";
    quantity.dispatchEvent(new Event("input"));

    // 2 × 9.50, before any option is ticked.
    expect(modal?.querySelector(".line-total")?.textContent).toContain("19.00");

    const cheese = [...(modal?.querySelectorAll("label.checkbox-row") ?? [])].find((row) =>
      row.textContent?.includes("Mit Käse"),
    );
    const box = cheese?.querySelector("input");
    if (box) {
      box.checked = true;
      box.dispatchEvent(new Event("change"));
    }
    expect(modal?.querySelector(".line-total")?.textContent).toContain("21.00");

    modal?.querySelector("form")?.dispatchEvent(new Event("submit"));
    await settle();

    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toMatchObject({
      menu_item_id: "m1",
      quantity: 2,
      modification_ids: ["mod2"],
    });
  });

  it("filters the menu by tag and by excluded allergen", async () => {
    const plain = {
      ...menuItem,
      id: "m2",
      name: "Falafel",
      tags: [],
      allergens: [],
      modifications: [],
    };
    stubServer({
      ...orderStubs(detail()),
      "GET /restaurants/r1/menu-items": { menu_items: [menuItem, plain] },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const tick = (label: string): void => {
      const row = [...rendered.querySelectorAll("label.checkbox-row")].find(
        (entry) => entry.textContent === label,
      );
      const box = row?.querySelector("input");
      if (box) {
        box.checked = true;
        box.dispatchEvent(new Event("change"));
      }
    };

    tick(app.t.t("tag.vegan"));
    expect(rendered.textContent).toContain("Döner Kebap");
    expect(rendered.textContent).not.toContain("Falafel");

    // Clearing brings both back, and excluding gluten removes the doner.
    [...rendered.querySelectorAll("button")]
      .find((control) => control.textContent === app.t.t("menu.filter.clear"))
      ?.click();
    tick(app.t.t("allergen.gluten"));

    expect(rendered.textContent).toContain("Falafel");
    expect(rendered.querySelector(".menu-item strong")?.textContent).toBe("Falafel");
  });

  it("collapses a category and says so to a screen reader", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const toggle = rendered.querySelector<HTMLButtonElement>(".category-toggle");
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");

    toggle?.click();
    await settle();

    const after = rendered.querySelector<HTMLButtonElement>(".category-toggle");
    expect(after?.getAttribute("aria-expanded")).toBe("false");
    expect(rendered.querySelector<HTMLElement>(".menu-items")?.hidden).toBe(true);
  });

  // 20.12: folding a category or ticking a filter rebuilds the menu, which used
  // to drop focus to the page: the toggle or the box that was just pressed was
  // replaced and nothing put the keyboard back on it.
  it("keeps focus on the toggle and the filter that were pressed", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    document.body.appendChild(rendered);
    await settle();

    const toggle = rendered.querySelector<HTMLButtonElement>(".category-toggle");
    toggle?.focus();
    toggle?.click();
    await settle();
    const folded = rendered.querySelector<HTMLButtonElement>(".category-toggle");
    expect(folded).not.toBe(toggle);
    expect(document.activeElement).toBe(folded);

    const filter = rendered.querySelector<HTMLInputElement>(".filter-group input[type='checkbox']");
    const key = filter?.dataset["key"];
    filter?.focus();
    filter?.click();
    await settle();
    const ticked = rendered.querySelector<HTMLInputElement>(`[data-key="${key ?? ""}"]`);
    expect(ticked).not.toBe(filter);
    expect(document.activeElement).toBe(ticked);

    // Unticking the last box keeps its group open around it, so focus stays
    // somewhere that can be seen.
    ticked?.click();
    await settle();
    const unticked = rendered.querySelector<HTMLInputElement>(`[data-key="${key ?? ""}"]`);
    expect(unticked?.closest("details")?.open).toBe(true);
    expect(document.activeElement).toBe(unticked);
    rendered.remove();
  });

  it("offers a way to add a dish the menu is missing", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const labels = [...rendered.querySelectorAll("button")].map((control) => control.textContent);
    expect(labels).toContain(app.t.t("order.add_missing_item"));
  });

  // 19.4: a dish is put right from the order, with the restaurant page's editor.
  function editButton(app: App, root: HTMLElement): HTMLButtonElement | null {
    const name = `${app.t.t("action.edit")}: ${menuItem.name}`;
    return root.querySelector<HTMLButtonElement>(`.menu-item button[aria-label='${name}']`);
  }

  it("edits a dish from the menu column and reloads the menu", async () => {
    const stubs = stubServer({
      ...orderStubs(detail()),
      "PATCH /restaurants/r1/menu-items/m1": { ...menuItem, price_cents: 1050 },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    editButton(app, rendered)?.click();
    await settle();

    const dialog = document.querySelector<HTMLElement>("[role='dialog']");
    const inputs = [...(dialog?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    // The editor opens on this dish, not on an empty one.
    expect(inputs.some((field) => field.value === menuItem.name)).toBe(true);

    // The order page asks for the menu at the order's time, in the query.
    const reads = (): number =>
      stubs.calls.filter(
        (call) => call.method === "GET" && call.path.split("?")[0] === "/restaurants/r1/menu-items",
      ).length;
    const before = reads();

    // The dialog's own Save, in its footer: each option row has one too.
    const save = [...(dialog?.querySelectorAll<HTMLButtonElement>(".modal-actions button") ?? [])].find(
      (control) => control.textContent === app.t.t("action.save"),
    );
    save!.click();
    await settle();

    const call = stubs.calls.find((entry) => entry.method === "PATCH");
    expect(call?.path).toBe("/restaurants/r1/menu-items/m1");
    expect(reads()).toBeGreaterThan(before);
  });

  it("offers an anonymous visitor no way to edit a dish", async () => {
    stubServer(orderStubs(header()));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(editButton(app, rendered)).toBeNull();
  });

  // The menu is the restaurant's, not the order's, so a closed order still
  // offers it: the price on the menu was wrong whether or not this order is.
  it("still offers the edit on a closed order, where nothing can be added", async () => {
    stubServer(orderStubs(detail({ deadline_at: soon(-2), fulfilment_at: soon(-1), status: "expired" })));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    expect(editButton(app, rendered)).not.toBeNull();
    expect(rendered.querySelector(`.menu-item button[aria-label^='${app.t.t("item.add")}:']`)).toBeNull();
  });
});

describe("live updates on the order page", () => {
  /** An EventSource whose events the test can deliver by hand. */
  function controllable(): {
    factory: (url: string) => EventSource;
    fire: (name: string, data: unknown) => void;
    opened: () => void;
  } {
    // Each source has listeners of its own, and closing it silences them, as a
    // real EventSource does. Shared listeners let a closed subscription go on
    // answering events and hid that its replacement did not (20.11).
    const sources: Map<string, ((event: Event) => void)[]>[] = [];
    const factory = (): EventSource => {
      const listeners = new Map<string, ((event: Event) => void)[]>();
      sources.push(listeners);
      return {
        readyState: 1,
        addEventListener: (name: string, listener: (event: Event) => void) => {
          listeners.set(name, [...(listeners.get(name) ?? []), listener]);
        },
        close: () => listeners.clear(),
      } as unknown as EventSource;
    };

    const deliver = (name: string, event: Event): void => {
      for (const listeners of sources) {
        for (const listener of listeners.get(name) ?? []) {
          listener(event);
        }
      }
    };

    return {
      factory,
      opened: () => deliver("open", new Event("open")),
      fire: (name, data) =>
        deliver(name, { data: JSON.stringify(data) } as unknown as Event),
    };
  }

  it("re-fetches the order when somebody else adds an item", async () => {
    const stubs = orderStubs(detail());
    stubServer(stubs);

    const app = mountApp(() => []);
    loggedIn(app);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    await settle();

    // The next fetch answers with a second item, as another browser's addition
    // would.
    const second = { ...orderItem, id: "i2", user_id: "u3", user_name: "Sam", item_name: "Falafel" };
    stubs["GET /orders/o1"] = detail({ items: [orderItem, second], item_count: 2 });
    stubServer(stubs);

    stream.opened();
    stream.fire("item.created", { id: "i2" });
    await settle(20);

    expect(rendered.textContent).toContain("Sam");
    expect(document.getElementById("live-region")?.textContent).toBe(app.t.t("order.live.changed"));
  });

  it("switches to read-only when the deadline passes while the page is open", async () => {
    const stubs = orderStubs(detail());
    stubServer(stubs);

    const app = mountApp(() => []);
    loggedIn(app);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    await settle();

    expect(
      [...rendered.querySelectorAll("button")].map((control) => control.textContent),
    ).toContain(app.t.t("item.add"));

    // F7.3: the server announces the expiry, and the page changes state without
    // a reload.
    stubs["GET /orders/o1"] = detail({ deadline_at: soon(-0.01), status: "expired" });
    stubServer(stubs);
    stream.opened();
    stream.fire("order.expired", { id: "o1" });
    await settle(20);

    expect(rendered.textContent).toContain(app.t.t("order.closed_notice"));
    expect(
      [...rendered.querySelectorAll("button")].map((control) => control.textContent),
    ).not.toContain(app.t.t("item.add"));
  });

  it("says so when the order is deleted underneath the page", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    await settle();

    stream.opened();
    stream.fire("order.deleted", { id: "o1" });
    await settle();

    expect(rendered.textContent).toContain(app.t.t("order.deleted"));
  });

  // 20.12: a live update rebuilds both columns, and used to drop focus to the
  // page for everybody watching -- a keyboard user lost their place whenever
  // somebody else ordered.
  it("keeps focus on the control it was on through a live update", async () => {
    stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    document.body.appendChild(rendered);
    await settle();

    const add = (): HTMLButtonElement | null =>
      rendered.querySelector<HTMLButtonElement>(`[data-key="add:${menuItem.id}"]`);
    const paid = (): HTMLInputElement | null =>
      rendered.querySelector<HTMLInputElement>(`[data-key="paid:${orderItem.id}"]`);

    add()?.focus();
    stream.opened();
    stream.fire("item.created", { id: "i2" });
    await settle(20);
    expect(document.activeElement).toBe(add());

    paid()?.focus();
    stream.fire("item.updated", { id: orderItem.id });
    await settle(20);
    expect(document.activeElement).toBe(paid());
    rendered.remove();
  });

  // 20.11: logging in or out makes the stream again, and the new one has to
  // answer the same way. It was made with a bare re-fetch: a deleted order
  // stayed on screen and no change was announced. The heading of a deleted
  // order is the local-time title, which 19.1 missed here.
  it("fetches the chat when the stream says it grew, and counts it in the tab", async () => {
    const stubs = orderStubs(detail({ message_count: 0 }));
    stubServer(stubs);

    const app = mountApp(() => []);
    loggedIn(app);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    await settle();

    stubs["GET /orders/o1/messages"] = {
      messages: [chatMessage({ body: "Essen ist da!" })],
    };
    const server = stubServer(stubs);
    stream.fire("order.message", { message_count: 1 });
    await settle(20);

    expect(chatTab(rendered)?.textContent).toBe(app.t.t("chat.tab", { count: 1 }));
    expect(rendered.querySelector(".chat-log")?.textContent).toContain("Essen ist da!");
    // A chat line is not an order change: the order is not fetched again for
    // it.
    expect(server.calls.filter((call) => call.path === "/orders/o1").length).toBe(0);
  });

  it("still handles a deleted order after logging in on the page", async () => {
    const when = "2026-09-10T10:30:00Z";
    stubServer(orderStubs(detail({ title: "Pinar Kebap — server time", fulfilment_at: when })));

    const app = mountApp(() => []);
    const stream = controllable();
    const rendered = await orderPage(app, "o1", { factory: stream.factory });
    await settle();

    loggedIn(app);
    await settle(20);

    stream.opened();
    stream.fire("order.deleted", { id: "o1" });
    await settle();

    expect(rendered.textContent).toContain(app.t.t("order.deleted"));
    expect(document.getElementById("live-region")?.textContent).toBe(app.t.t("order.deleted"));
    expect(rendered.textContent).toContain(`Pinar Kebap — ${formatDateTime(app.language, when)}`);
    expect(rendered.textContent).not.toContain("server time");
  });
});

/** A chat line as the server sends it. */
function chatMessage(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "msg1",
    user_id: "u2",
    user_name: "Alex",
    body: "Bin unterwegs",
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

function chatTab(rendered: HTMLElement): HTMLButtonElement | null {
  return rendered.querySelector<HTMLButtonElement>("#tab-order-chat");
}

describe("the chat on the order page", () => {
  it("puts the menu in the first tab and the chat, counted, in the second", async () => {
    stubServer({
      ...orderStubs(detail({ message_count: 2 })),
      "GET /orders/o1/messages": {
        messages: [
          chatMessage({ user_name: "Jo", user_id: "u1", body: "Wer holt?" }),
          chatMessage({ id: "msg2", body: "Ich!" }),
        ],
      },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const labels = [...rendered.querySelectorAll("[role=tab]")].map((tab) => tab.textContent);
    expect(labels).toEqual([app.t.t("menu.items"), app.t.t("chat.tab", { count: 2 })]);
    // The menu is showing, as it always was.
    expect(rendered.querySelector<HTMLElement>("#panel-order-menu")?.hidden).toBe(false);
    expect(rendered.querySelector<HTMLElement>("#panel-order-chat")?.hidden).toBe(true);

    chatTab(rendered)?.click();
    expect(rendered.querySelector<HTMLElement>("#panel-order-chat")?.hidden).toBe(false);

    // Name in bold, the time in brackets, a colon, the message.
    const lines = [...rendered.querySelectorAll(".chat-line")];
    expect(lines.map((line) => line.querySelector("strong")?.textContent)).toEqual(["Jo", "Alex"]);
    expect(lines[1]?.textContent).toMatch(/^Alex \(.+\): Ich!$/);
  });

  it("writes a message as text, never as markup", async () => {
    stubServer({
      ...orderStubs(detail({ message_count: 1 })),
      "GET /orders/o1/messages": { messages: [chatMessage({ body: "<b>laut</b>" })] },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const line = rendered.querySelector(".chat-line");
    expect(line?.querySelector("b")).toBeNull();
    expect(line?.textContent).toContain("<b>laut</b>");
  });

  it("sends on Enter, clears the field and reads the chat again", async () => {
    const server = stubServer({
      ...orderStubs(detail()),
      "POST /orders/o1/messages": { status: 201, body: chatMessage({ body: "Bin da" }) },
    });

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const field = rendered.querySelector<HTMLInputElement>(".chat-compose input");
    const compose = rendered.querySelector<HTMLFormElement>(".chat-compose");
    if (!field || !compose) {
      throw new Error("the chat has no field to write in");
    }
    field.value = "  Bin da  ";
    // Enter in a text field submits its form; jsdom does not simulate the key.
    // A form outside the document is not submitted (jsdom 31.2 follows the
    // specification here), and on the real page it is always inside it.
    document.body.append(rendered);
    compose.requestSubmit();
    await settle(20);

    const post = server.calls.find((call) => call.method === "POST");
    expect(post).toEqual({ method: "POST", path: "/orders/o1/messages", body: { body: "Bin da" } });
    expect(field.value).toBe("");
    const reads = server.calls.filter(
      (call) => call.path === "/orders/o1/messages" && call.method === "GET",
    );
    expect(reads.length).toBe(2);
  });

  it("sends nothing for an empty message", async () => {
    const server = stubServer(orderStubs(detail()));

    const app = mountApp(() => []);
    loggedIn(app);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    // In the document, or jsdom would not submit and this would pass vacuously.
    document.body.append(rendered);
    rendered.querySelector<HTMLFormElement>(".chat-compose")?.requestSubmit();
    await settle();
    expect(server.calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("keeps the chat from somebody signed in who is not taking part, and says why", async () => {
    const server = stubServer(orderStubs(detail({ message_count: 3 })));

    const app = mountApp(() => []);
    app.session.set({ id: "u9", name: "sam", display_name: "Sam", is_admin: false });
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const tab = chatTab(rendered);
    expect(tab?.getAttribute("aria-disabled")).toBe("true");
    expect(tab?.title).toBe(app.t.t("chat.participants_only"));
    // They may know how many messages there are, not what they say.
    expect(tab?.textContent).toBe(app.t.t("chat.tab", { count: 3 }));
    tab?.click();
    expect(rendered.querySelector<HTMLElement>("#panel-order-chat")?.hidden).toBe(true);
    expect(server.calls.some((call) => call.path === "/orders/o1/messages")).toBe(false);
  });

  it("offers an anonymous visitor the tab, closed, without a count", async () => {
    stubServer(orderStubs(header()));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const tab = chatTab(rendered);
    expect(tab?.textContent).toBe(app.t.t("chat.tab.plain"));
    expect(tab?.getAttribute("aria-disabled")).toBe("true");
    expect(tab?.title).toBe(app.t.t("chat.login"));
  });

  it("steps over the closed chat tab with the arrow keys", async () => {
    stubServer(orderStubs(header()));

    const app = mountApp(() => []);
    const rendered = await orderPage(app, "o1", { factory: silentFactory });
    await settle();

    const menuTab = rendered.querySelector<HTMLButtonElement>("#tab-order-menu");
    menuTab?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(menuTab?.getAttribute("aria-selected")).toBe("true");
    expect(chatTab(rendered)?.getAttribute("aria-selected")).toBe("false");
  });
});
