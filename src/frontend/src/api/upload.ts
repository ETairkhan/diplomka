// fetch cannot tell how much of a file has already been sent, XMLHttpRequest can.
function upload(
    url: string,
    init: RequestInit,
    onProgress: (percent: number) => void
): Promise<Response> {
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(init.method ?? "POST", url);
        xhr.withCredentials = init.credentials === "include";
        new Headers(init.headers).forEach((value, name) => xhr.setRequestHeader(name, value));
        xhr.upload.onprogress = ({ loaded, total }) => {
            onProgress(Math.round((loaded / total) * 100));
        };
        xhr.onload = () => resolve(new Response(xhr.responseText || null, { status: xhr.status }));
        xhr.onerror = () => reject(new TypeError("Network request failed"));
        init.signal?.addEventListener("abort", () => {
            xhr.abort();
            reject(init.signal?.reason);
        });
        xhr.send(init.body as XMLHttpRequestBodyInit);
    });
}

export default upload;
