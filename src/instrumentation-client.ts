import { initBotId } from "botid/client/core";

// Server actions POST to the page they are invoked from, so these are the pages
// that render the newsletter form. Any new page with the form must be added
// here, otherwise checkBotId() treats every visitor on it as a bot.
initBotId({
  protect: [
    { path: "/blog", method: "POST" },
    { path: "/blog/*", method: "POST" },
  ],
});
