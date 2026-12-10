import type { LxdApiResponse } from "types/apiResponse";
import type { Replication, ReplicationPost } from "types/replication";
import { handleResponse } from "util/helpers";

export const createReplication = async (
  payload: ReplicationPost,
): Promise<Replication> => {
  return fetch("/1.0/replications", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  })
    .then(handleResponse)
    .then((data) => (data as LxdApiResponse<Replication>).metadata);
};
