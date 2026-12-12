import type { IncomingMessage, ServerResponse } from "node:http";
import type { Review } from "./dist/index.js";
import type { Listing, Receipt } from "./dist/destination.js";

type Thread = Listing["threads"][number];
type Provider = Pick<Thread, "provider" | "host"> & {
  unavailable: string;
  list(): Promise<(Omit<Thread, "provider" | "host"> & { activity: number })[]>;
  send(request: { threadId: string; requestId: string; text: string }): Promise<Receipt>;
};

export function createReviewBridge(
  cwd: string,
  providers?: Provider[],
): {
  (request: { action: "list" }): Promise<Listing>;
  (request: {
    action: "send";
    instance: string;
    provider: Thread["provider"];
    host: string;
    threadId: string;
    requestId: string;
    review: Review;
  }): Promise<Receipt>;
};

export function reviewHandler(
  port: number,
  cwd?: string,
  options?: { providers?: Provider[]; t3Speech?: boolean },
): (request: IncomingMessage, response: ServerResponse) => Promise<void | ServerResponse>;
