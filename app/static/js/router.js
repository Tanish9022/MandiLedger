const routes = [];
let container = null;
let afterRender = null;

export function registerRoute(pattern, handler) {
  routes.push({ pattern, handler });
}

export function navigate(hash) {
  window.location.hash = hash.startsWith("#") ? hash : `#${hash}`;
}

export function initRouter(rootEl, onRoute) {
  container = rootEl;
  afterRender = onRoute;
  window.addEventListener("hashchange", renderCurrent);
  renderCurrent();
}

export async function renderCurrent() {
  if (!container) return;
  const raw = window.location.hash.replace(/^#/, "") || "/welcome";
  const path = raw.split("?")[0];

  let match = null;
  let params = {};

  for (const r of routes) {
    if (typeof r.pattern === "string" && r.pattern === path) {
      match = r;
      break;
    }
    if (r.pattern instanceof RegExp) {
      const m = path.match(r.pattern);
      if (m) {
        match = r;
        params = m.groups || { id: m[1] };
        break;
      }
    }
  }

  if (!match) {
    navigate("/welcome");
    return;
  }

  container.classList.remove("screen-enter");
  void container.offsetWidth;
  container.classList.add("screen-enter");

  await match.handler(container, params);
  if (afterRender) afterRender(path);
}

