'use strict';
// claude.ai artifact build only: the viewer blocks plain <a download> links, so
// file downloads go through the artifact "downloads" capability instead.
(function () {
  const blobs = new Map();
  const create = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (obj) => { const url = create(obj); blobs.set(url, obj); return url; };
  const ready = window.claude?.use ? window.claude.use('downloads').catch(() => null) : Promise.resolve(null);
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const blob = this.download && blobs.get(this.href);
    if (!blob) return click.call(this);
    const filename = this.download;
    ready.then((downloads) => {
      if (!downloads) { toast('Descărcarea nu este disponibilă', 'Deschideți versiunea de pe GitHub pentru export.', 'error'); return; }
      return downloads.save({ filename, data: blob }).catch((e) => { if (e?.code !== 'declined') toast('Descărcare eșuată', e?.message || '', 'error'); });
    });
  };
})();
