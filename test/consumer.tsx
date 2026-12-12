import { strict as assert } from "node:assert";
import { createServer } from "node:http";
import { renderToString } from "react-dom/server";
import { PointReview, type PointReviewProps, type Review } from "@devalparikh/point-review";
import { createReviewBridge, reviewHandler } from "@devalparikh/point-review/bridge";

const props: PointReviewProps = { pathname: "/shop", onSubmit: (review: Review) => review.notes };
assert.equal(renderToString(<PointReview {...props} />), "");
const bridge = createReviewBridge(process.cwd(), []);
const result = await bridge({ action: "list" });
assert.deepEqual(result.threads, []);
createServer(reviewHandler(3000));
