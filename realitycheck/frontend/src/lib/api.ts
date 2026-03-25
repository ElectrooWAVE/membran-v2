interface ApiResponse<T> {
  data: T | null;
  error: string | null;
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function fetchWithErrors<T>(
  url: string, 
  options?: RequestInit, 
  isMemBrain = false
): Promise<ApiResponse<T>> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000); // 30s timeout
    
    // Check if offline (basic check)
    if (!navigator.onLine) {
      clearTimeout(timeoutId);
      // Logic for IndexedDB offline queueing would be handled by the caller or a service worker
      return { data: null, error: "Saved offline — will sync when connected" };
    }

    let response = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(timeoutId);

    // MemBrain specifics
    if (isMemBrain) {
      if (response.status === 403) {
        return { data: null, error: "Memory limit reached — upgrade your plan" };
      }
      
      // Exponential backoff for 429
      if (response.status === 429) {
        const delays = [2000, 4000, 8000];
        for (let attempt = 0; attempt < 3; attempt++) {
          await sleep(delays[attempt]);
          response = await fetch(url, options); // Retry without timeout here for simplicity
          if (response.status !== 429) break;
        }
        if (response.status === 429) {
           return { data: null, error: "AI is taking longer than expected, please retry" };
        }
      }
    }

    if (!response.ok) {
      return { data: null, error: `API Error: ${response.statusText}` };
    }

    const data = await response.json();
    return { data, error: null };
  } catch (error: any) {
    if (error.name === 'AbortError') {
      return { data: null, error: "AI is taking longer than expected, please retry" };
    }
    return { data: null, error: "An unexpected error occurred" };
  }
}
