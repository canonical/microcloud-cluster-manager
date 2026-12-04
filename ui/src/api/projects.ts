import type { LxdApiResponse } from "types/apiResponse";
import type { LxdProject } from "types/project";
import { handleResponse } from "util/helpers";

export const fetchProjects = async (cluster: string): Promise<LxdProject[]> => {
  return fetch(`/1.0/remote-cluster/${encodeURIComponent(cluster)}/projects`)
    .then(handleResponse)
    .then((data) => (data as LxdApiResponse<LxdProject[]>).metadata);
};
