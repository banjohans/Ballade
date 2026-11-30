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
    closeMenu.textContent = 'Lukk meny';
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
})();
