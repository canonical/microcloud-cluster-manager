import type { LxdApiResponse } from "types/apiResponse";
import type {
  McmClusterLinkList,
  LxdClusterLinkState,
} from "types/cluster-link";
import { handleResponse } from "util/helpers";

export const fetchClusterLinks = async (
  cluster?: string,
): Promise<McmClusterLinkList> => {
  const params = new URLSearchParams();

  if (cluster === undefined) {
    params.set("all-clusters", "true");
  } else {
    params.set("cluster", cluster);
  }

  const result = await fetch(`/1.0/cluster-links?${params.toString()}`)
    .then(handleResponse)
    .then((data) => (data as LxdApiResponse<McmClusterLinkList>).metadata);
  if (cluster !== undefined && result.errors.length > 0) {
    throw new Error(result.errors[0].error);
  }
  return result;
};

export const createClusterLink = async (
  source: string,
  payload: string,
): Promise<void> => {
  const params = new URLSearchParams();
  params.set("cluster", source);

  await fetch(`/1.0/cluster-links?${params.toString()}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: payload,
  }).then(handleResponse);
};

export const updateClusterLink = async (
  source: string,
  clusterLinkName: string,
  body: string,
): Promise<void> => {
  const params = new URLSearchParams();
  params.set("cluster", source);

  await fetch(
    `/1.0/cluster-links/${encodeURIComponent(clusterLinkName)}?${params.toString()}`,
    {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body,
    },
  ).then(handleResponse);
};

export const deleteClusterLink = async (
  source: string,
  clusterLinkName: string,
  cleanupTarget: boolean,
): Promise<void> => {
  const params = new URLSearchParams();
  params.set("cluster", source);
  if (cleanupTarget) {
    params.set("cleanupTarget", "true");
  }

  await fetch(
    `/1.0/cluster-links/${encodeURIComponent(clusterLinkName)}?${params.toString()}`,
    {
      method: "DELETE",
    },
  ).then(handleResponse);
};

export const fetchClusterLinkState = async (
  remoteClusterName: string,
  linkName: string,
): Promise<LxdClusterLinkState> => {
  const params = new URLSearchParams({ cluster: remoteClusterName });
  return fetch(
    `/1.0/cluster-links/${encodeURIComponent(linkName)}/state?${params.toString()}`,
  )
    .then(handleResponse)
    .then((data) => (data as LxdApiResponse<LxdClusterLinkState>).metadata);
};
