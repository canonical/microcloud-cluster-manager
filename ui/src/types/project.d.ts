export interface LxdProject {
  name: string;
  description?: string;
  config?: Record<string, string>;
  replica_mode?: "leader" | "standby";
}
