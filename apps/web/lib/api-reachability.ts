import axios from 'axios';

/** True when axios could not get any HTTP response (API down, CORS, offline). */
export function isApiNetworkError(err: unknown): boolean {
  return axios.isAxiosError(err) && !err.response;
}