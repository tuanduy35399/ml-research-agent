// Một chỗ gọi HTTP, để các màn hình không phải xử lý Response lặp lại.
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, options).catch((error: unknown) => {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new Error(error instanceof DOMException && error.name === 'TimeoutError'
      ? 'Backend chưa phản hồi kịp. Hãy thử lại.'
      : 'Mất kết nối với backend. Hãy thử lại.');
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const detail = typeof body?.detail === 'string' ? body.detail : response.status >= 500
      ? 'Backend chưa phản hồi thành công. Hãy thử lại.'
      : 'Dữ liệu gửi lên chưa hợp lệ.';
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}
