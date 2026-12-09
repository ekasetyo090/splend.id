export default {
  fetch(): Response {
    return new Response("Test worker entry", { status: 200 });
  },
};
