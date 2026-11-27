// Một chỗ gọi HTTP, để các màn hình không phải xử lý Response lặp lại.
export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) {
    const body = await response.json();
    const detail = typeof body.detail === 'string' ? body.detail : 'Dữ liệu gửi lên chưa hợp lệ.';
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}
