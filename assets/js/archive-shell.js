'use strict';

(() => {
  function initializeArchiveShell() {
    const header = document.querySelector('header');
    const navigation = header?.querySelector('nav');
    const main = document.querySelector('main.wrap');
    const searchForm = document.getElementById('searchForm');
    const searchFilters = main?.querySelector('.filters');
    const notice = main?.querySelector('.notice');
    const geographyButton = navigation?.querySelector('#mapBtn');

    if (
      !header ||
      !navigation ||
      !main ||
      !searchForm ||
      !searchFilters ||
      !notice ||
      !geographyButton
    ) {
      throw new Error('Archive shell requires shared header, search, filters and notice elements.');
    }

    if (header.dataset.archiveShellReady === 'true') return;
    header.dataset.archiveShellReady = 'true';
    document.body.classList.add('archive-app');

    const brand = header.querySelector('.brand');
    if (brand) {
      const homeLink = document.createElement('button');
      homeLink.className = brand.className;
      homeLink.type = 'button';
      homeLink.textContent = brand.textContent;
      homeLink.setAttribute('aria-label', 'Balladearkivet – til forsida');
      homeLink.addEventListener('click', () => {
        window.show('home');
        window.dispatchEvent(new Event('archive:home'));
      });
      brand.replaceWith(homeLink);
    }

    const menuDialog = document.createElement('dialog');
    menuDialog.className = 'navigation-dialog';
    menuDialog.setAttribute('aria-label', 'Navigasjon');
    const menuHeading = document.createElement('h2');
    menuHeading.textContent = 'Navigasjon';
    const menuItems = document.createElement('nav');
    menuItems.setAttribute('aria-label', 'Hovudmeny');
    const legacyItem = document.createElement('div');
    legacyItem.className = 'legacy-menu-item';
    const closeMenu = document.createElement('button');
    closeMenu.className = 'secondary menu-close';
    closeMenu.type = 'button';
    closeMenu.textContent = '×';
    closeMenu.setAttribute('aria-label', 'Lukk meny');
    closeMenu.addEventListener('click', () => menuDialog.close());

    const menuButtons = [...navigation.querySelectorAll('button')];
    navigation.replaceChildren();
    for (const button of menuButtons) {
      if (button.id === 'mapBtn') {
        button.onclick = null;
        button.className = 'secondary geography-trigger';
        button.textContent = 'Geografi';
        button.setAttribute('aria-label', 'Opne geografisk kart');
        menuItems.append(button);
      } else if (button.id === 'legacyArchiveBtn') {
        legacyItem.append(button);
      } else {
        menuItems.append(button);
      }
    }
    if (!legacyItem.childElementCount) {
      const legacyButton = document.createElement('button');
      legacyButton.id = 'legacyArchiveBtn';
      legacyButton.type = 'button';
      legacyButton.textContent = 'Historisk arkiv';
      legacyButton.addEventListener('click', () => {
        window.show('classicArchive');
        menuDialog.close();
      });
      legacyItem.append(legacyButton);
    }

    menuItems.addEventListener('click', (event) => {
      if (event.target instanceof HTMLButtonElement) menuDialog.close();
    });

    menuDialog.append(menuHeading, closeMenu, menuItems, legacyItem);
    document.body.append(menuDialog);

    const menuButton = document.createElement('button');
    menuButton.className = 'menu-trigger';
    menuButton.type = 'button';
    menuButton.setAttribute('aria-label', 'Opne meny');
    menuButton.setAttribute('aria-haspopup', 'dialog');
    menuButton.setAttribute('aria-expanded', 'false');
    menuButton.innerHTML =
      '<span aria-hidden="true" class="menu-icon"><span></span><span></span><span></span></span>';
    menuButton.addEventListener('click', () => {
      menuDialog.showModal();
      menuButton.setAttribute('aria-expanded', 'true');
    });
    menuDialog.addEventListener('close', () => {
      menuButton.setAttribute('aria-expanded', 'false');
      menuButton.focus();
    });

    const searchShell = document.createElement('section');
    searchShell.className = 'global-search';
    searchShell.setAttribute('aria-label', 'Søk i Balladearkivet');
    const searchRow = document.createElement('div');
    searchRow.className = 'global-search-row';
    searchRow.append(searchForm);
    const resetButton = document.createElement('button');
    resetButton.className = 'secondary global-reset';
    resetButton.type = 'button';
    resetButton.textContent = 'Nullstill';
    resetButton.setAttribute('aria-label', 'Nullstill alle søk og avgrensingar');
    resetButton.addEventListener('click', () =>
      window.dispatchEvent(new Event('archive:reset'))
    );
    searchRow.append(resetButton);

    const advanced = document.createElement('details');
    advanced.className = 'advanced-search';
    const advancedSummary = document.createElement('summary');
    advancedSummary.textContent = 'Avansert søk';
    const advancedPanel = document.createElement('div');
    advancedPanel.className = 'advanced-search-panel';
    const heading = searchFilters.querySelector('h3');
    if (heading) heading.remove();
    const helperText = searchFilters.querySelector('p');
    if (helperText) helperText.remove();
    searchFilters.classList.add('advanced-search-fields');
    advancedPanel.append(searchFilters);
    advanced.append(advancedSummary, advancedPanel);

    searchRow.append(advanced);
    searchShell.append(searchRow);
    header.querySelector('.head')?.append(searchShell, menuButton);

    const query = searchForm.querySelector('input[type="search"]');
    query?.setAttribute('aria-label', 'Søk etter tittel, tekst, namn eller BIN');
    query?.setAttribute('autocomplete', 'off');
    searchForm.setAttribute('role', 'search');
    searchForm.querySelector('button')?.setAttribute('aria-label', 'Søk');

    return { header, menuDialog, menuButton, searchShell, advanced, resetButton };
  }

  window.initializeArchiveShell = initializeArchiveShell;

  /**
   * A quiet warning symbol for caveats that recur on many pages. The full text opens as a small
   * popup, and is always available to screen readers through aria-describedby.
   * The popup lives on <body> so transformed or scrolling containers cannot clip or offset it.
   */
  let caveatCount = 0;
  let openCaveat = null;

  function closeOpenCaveat(restoreFocus = false) {
    if (!openCaveat) return;
    const { button, popup } = openCaveat;
    popup.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    openCaveat = null;
    if (restoreFocus) button.focus();
  }

  function placePopup(button, popup) {
    const rect = button.getBoundingClientRect();
    const margin = 8;
    popup.style.maxWidth = `${Math.min(340, window.innerWidth - margin * 2)}px`;
    const width = popup.offsetWidth;
    const height = popup.offsetHeight;
    const left = Math.max(margin, Math.min(rect.left - 12, window.innerWidth - width - margin));
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight - margin ? Math.max(margin, rect.top - height - 6) : below;
    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(top)}px`;
  }

  const CAVEAT_ICONS = {
    warning: '<path d="M12 4 2.8 19.5h18.4z"/><path d="M12 10v4.2M12 16.9v.2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.4"/>',
  };

  window.createCaveat = (text, label = 'Merknad', kind = 'warning') => {
    caveatCount += 1;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `caveat-button${kind === 'info' ? ' is-info' : ''}`;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-expanded', 'false');
    button.innerHTML =
      `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${CAVEAT_ICONS[kind] ?? CAVEAT_ICONS.warning}</svg>`;

    const popup = document.createElement('div');
    popup.id = `caveat-${caveatCount}`;
    popup.className = 'caveat-popup';
    popup.setAttribute('role', 'note');
    popup.hidden = true;
    popup.textContent = text;
    document.body.append(popup);
    button.setAttribute('aria-describedby', popup.id);
    button.setAttribute('aria-controls', popup.id);

    button.addEventListener('click', (event) => {
      event.stopPropagation();
      event.preventDefault();
      const wasOpen = openCaveat?.button === button;
      closeOpenCaveat();
      if (wasOpen) return;
      popup.hidden = false;
      placePopup(button, popup);
      button.setAttribute('aria-expanded', 'true');
      openCaveat = { button, popup };
    });
    return button;
  };

  document.addEventListener('click', (event) => {
    if (openCaveat && !openCaveat.popup.contains(event.target)) closeOpenCaveat();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openCaveat) closeOpenCaveat(true);
  });
  const followOpenCaveat = () => {
    if (!openCaveat) return;
    if (!openCaveat.button.isConnected || !openCaveat.button.getClientRects().length) closeOpenCaveat();
    else placePopup(openCaveat.button, openCaveat.popup);
  };
  window.addEventListener('resize', followOpenCaveat);
  document.addEventListener('scroll', followOpenCaveat, true);
})();
