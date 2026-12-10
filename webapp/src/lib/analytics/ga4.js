const layerName = 'oriAnalyticsLayer';

export function createGa4(browser, id) {
  let started = false;
  function gtag() {
    browser[layerName].push(arguments);
  }

  function send(name, payload) {
    browser[`ga-disable-${id}`] = false;
    if (!started) {
      browser[layerName] = [];
      const { page_location, page_title, page_referrer } = payload;
      gtag('consent', 'default', {
        analytics_storage: 'granted', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied',
      });
      gtag('js', new Date());
      gtag('config', id, {
        send_page_view: false, page_location, page_title, page_referrer,
        allow_google_signals: false, allow_ad_personalization_signals: false,
      });
      const script = browser.document.createElement('script');
      script.async = true;
      script.referrerPolicy = 'no-referrer';
      script.src = `https://www.googletagmanager.com/gtag/js?id=${id}&l=${layerName}`;
      browser.document.head.append(script);
      started = true;
    }
    const { page_location, page_title, page_referrer } = payload;
    gtag('set', { page_location, page_title, page_referrer });
    gtag('event', name, { ...payload, send_to: id });
  }

  return {
    send,
    suspend() { if (started) browser[`ga-disable-${id}`] = true; },
    get started() { return started; },
  };
}
