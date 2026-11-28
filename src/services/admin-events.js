import { EventEmitter } from "node:events";

const events = new EventEmitter();
events.setMaxListeners(0);

export function publishAdminEvent(type, orderId) {
  events.emit("update", {
    type,
    orderId,
    at: new Date().toISOString()
  });
}

export function subscribeAdminEvents(listener) {
  events.on("update", listener);
  return () => events.off("update", listener);
}
