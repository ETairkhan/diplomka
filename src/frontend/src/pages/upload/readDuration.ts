// Not every format is known to the browser, then the duration stays unknown.
function readDuration(file: File): Promise<number | undefined> {
    return new Promise((resolve) => {
        const video = document.createElement("video");
        const url = URL.createObjectURL(file);

        function finish() {
            URL.revokeObjectURL(url);
            resolve(Number.isFinite(video.duration) ? video.duration : undefined);
        }

        video.onloadedmetadata = () => {
            if (video.duration !== Infinity) {
                finish();
                return;
            }
            // A recording made in a browser keeps no duration until it is rewound to the end.
            video.onseeked = finish;
            video.currentTime = Number.MAX_SAFE_INTEGER;
        };
        video.onerror = finish;
        video.preload = "metadata";
        video.src = url;
    });
}

export default readDuration;
