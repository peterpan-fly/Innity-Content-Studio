import { adapterContract } from "./contract.ts";
import { createMockAdapter } from "./mock.ts";
adapterContract("mock", createMockAdapter, { adId: "a1", adGroupId: "g1", campaignId: "c1" });
