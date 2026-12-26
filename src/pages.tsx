import React, { useEffect, useRef, useState } from 'react'
import { version } from '../package.json'

export const repository = 'https://github.com/arjsr33/cosmos3d'
export const sections = {
  about: 'About Cosmos3D',
  privacy: 'Privacy policy',
  accessibility: 'Accessibility',
  contribute: 'Contribute to Cosmos3D'
}
export type Section = keyof typeof sections

export function sectionFor (hash: string): Section | undefined {
  const key = hash.slice(2)
  if (hash.startsWith('#/') && Object.hasOwn(sections, key)) return key as Section
}

function Email ({ to }: { to: 'contact' | 'privacy' | 'security' }) {
  const address = to + '@cosmos3d.org'
  return <a href={'mailto:' + address}>{address}</a>
}

function About () {
  return <>
    <p>Start at Earth, visit a moon of Saturn or trace our place in the cosmic web. Cosmos3D is a personal, non-commercial astronomy project maintained in India by Arjun K.</p>
    <h3>Contact the maintainer</h3>
    <dl>
      <dt>Questions, feedback and accessibility</dt><dd><Email to="contact" /></dd>
      <dt>Privacy and personal data requests</dt><dd><Email to="privacy" /></dd>
      <dt>Private security reports</dt><dd><Email to="security" /></dd>
    </dl>
    <h3>How to read the scene</h3>
    <p>Open <strong>Position &amp; sources</strong> to see how an object was placed. A position can be more certain on the sky than in depth. The explorer uses several kinds of evidence.</p>
    <dl>
      <dt>Observed</dt><dd>Survey coordinates, measured light and telescope images. An image may use infrared or ultraviolet data outside the visible spectrum.</dd>
      <dt>Calculated</dt><dd>Positions derived from ephemerides, orbital elements or sky coordinates. At 1×, one second in the model takes one second of real time. You can speed up playback to follow longer orbits.</dd>
      <dt>Estimated</dt><dd>A host or group distance can stand in for a missing measurement. Some black hole depths use nearby sightlines. A shared direction does not prove a physical association.</dd>
      <dt>Illustrative</dt><dd>Surfaces without detailed maps, plasma motion and black hole close-ups are reconstructions. Display sizes and orbit spacing can be exaggerated for readability.</dd>
      <dt>Procedural</dt><dd>Decorative stars, dust and belt particles give visual context. Only individually identified destinations appear in the search catalogue.</dd>
    </dl>
    <p>These views are for learning. Use authoritative ephemerides for observation planning or navigation.</p>
    <h3>Data and credits</h3>
    <p>Sources include <a href="https://ssd.jpl.nasa.gov/">JPL</a>, the <a href="https://exoplanetarchive.ipac.caltech.edu/">NASA Exoplanet Archive</a>, <a href="https://cds.unistra.fr/">CDS</a>, <a href="https://www.sdss.org/">SDSS</a> and ESA’s Planck mission. Individual panels identify imagery, models, catalogue editions and adaptations.</p>
    <p>Original code is MIT licensed. Images, fonts and datasets have separate terms. See the <a href={repository + '/blob/main/ATTRIBUTION.md'}>credits and source licences</a>.</p>
    <p><a href="./notices.txt">Licences and notices</a></p>
    <p>Version {version} · <a href={repository}>Source on GitHub</a> · <a href="#/contribute">Contribute</a></p>
  </>
}

function Privacy () {
  return <>
    <p>Effective 27 December 2026 · Cosmos3D is a personal educational project run by Arjun K in India. This policy covers cosmos3d.org, www.cosmos3d.org and the GitHub Pages mirror.</p>
    <p>Email <Email to="privacy" /> with privacy questions, complaints or requests to access, correct or erase personal information. Please keep personal details out of public GitHub issues.</p>
    <h3>What happens during a visit</h3>
    <p>You can explore without an account. The application does not request your physical location, sell personal information, serve advertising or set tracking cookies. It performs searches and renders scenes on your device. Search text is not sent to a search service.</p>
    <p>Cloudflare delivers the custom domains. GitHub serves the mirror and records IP addresses for security. Hosting providers receive network and request information such as your IP address, browser, requested files and time. They may keep security logs or use security cookies. Asset requests can indicate which content you opened.</p>
    <p>On the custom domains, Cloudflare can add a <a href="https://developers.cloudflare.com/web-analytics/data-metrics/data-origin-and-collection/">Web Analytics beacon</a> to measure page visits, loading times and responsiveness. The browser sends these measurements to Cloudflare. The beacon is separate from the explorer’s local search and history.</p>
    <p>Some galaxy views request images directly from <a href="https://cds.unistra.fr/">CDS</a>, <a href="https://www.legacysurvey.org/">Legacy Surveys</a> or <a href="https://www.sdss.org/">SDSS</a>. These services receive your IP address and the astronomical coordinates requested. Links to external sites open under their own policies.</p>
    <h3>On your device</h3>
    <p>Local storage remembers graphics preferences and up to six recent destinations. Choose <strong>Clear recent</strong> in search to erase those destinations. IndexedDB stores public search catalogues. Browser caches and a service worker store files for faster loading and offline use. These remain until replaced, cleared or evicted. Clearing site data in your browser removes them for that address. Blocking storage may reduce offline functionality.</p>
    <h3>Messages and contributions</h3>
    <p>All three project email addresses reach the maintainer’s mailbox hosted by Zoho Mail. The maintainer uses your email address, message and attachments to respond, fix problems or handle requests. Correspondence is kept while needed for that work or legal obligations. Send only what is needed for your request. Public issues and contributions on GitHub can remain in repository history.</p>
    <p>Service providers may process information outside India. Their own retention and transfer terms apply. See the privacy policies of <a href="https://www.zoho.com/privacy.html">Zoho</a>, <a href="https://www.cloudflare.com/privacypolicy/">Cloudflare</a> and <a href="https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement">GitHub</a>.</p>
    <h3>Children and your choices</h3>
    <p>The explorer does not ask children for personal details. Children should ask an adult before contacting the project or posting publicly. Parents and guardians may contact the maintainer about information a child has shared.</p>
    <p>Changes to this policy will be published here with a new effective date.</p>
  </>
}

export function Article ({ section }: { section: Section }) {
  if (section === 'about') return <About />
  if (section === 'privacy') return <Privacy />
  if (section === 'accessibility') return <>
    <p>Cosmos3D aims to meet WCAG 2.2 Level AA. This is a continuing effort. Some 3D relationships, animated surfaces and survey images do not yet have fully equivalent text descriptions.</p>
    <h3>Explore without dragging</h3>
    <p>Use the <a href="./?mode=text">text catalogue</a> to browse names, types, aliases and available distances without WebGL. It opens automatically when the 3D renderer cannot start.</p>
    <p>Press / to search by name or catalogue ID. Choose a type to browse a list. Use the arrow keys and Enter to visit a result. Tab moves between links and controls. Escape closes a dialog or steps back from an object.</p>
    <p>Use + and − to zoom, H for controls, F for fullscreen and Space for orbital playback. The Solar System offers camera presets on 1, 2 and 3. Press R to reset. Shortcuts are inactive in search fields.</p>
    <p>Use Reduce motion to limit animated flights. Pause motion stops automatic scene movement. Open Info or Position &amp; sources for written facts, estimates and references. WebGL is required for the 3D view.</p>
    <h3>Accessibility support</h3>
    <p>To report a barrier or request an alternative format, email <Email to="contact" />. You can also open a <a href={repository + '/issues/new'}>public accessibility issue</a>. Sharing the page, device and task helps us reproduce the issue.</p>
  </>
  return <>
    <p>Help improve the catalogue, correct a scientific detail, test accessibility or contribute code. Start at <a href={repository}>arjsr33/cosmos3d</a>.</p>
    <ol><li>Check <a href={repository + '/issues'}>open issues</a>. For a correction, include the object link and a primary source.</li>
    <li>Fork the repository and follow the <a href={repository + '/blob/main/CONTRIBUTING.md'}>contributor guide</a>.</li>
    <li>Submit a pull request with test results, source references and permission details for any new assets.</li></ol>
    <h3>Where to write</h3>
    <p>Send questions and feedback to <Email to="contact" />. For privacy requests, email <Email to="privacy" />.</p>
    <p>Report security issues privately to <Email to="security" /> or use <a href={repository + '/security/advisories/new'}>GitHub’s private reporting form</a>. Keep sensitive details out of public issues and pull requests.</p>
  </>
}

export function ProjectLinks () {
  return <footer className="project-links" aria-label="Project information">
    <a href="#/about">About</a><a href="#/privacy">Privacy</a>
    <a href="#/accessibility">Accessibility</a><a href="#/contribute">Contribute</a>
    <a href={repository}>GitHub ↗</a>
  </footer>
}

export function PageDialog () {
  const ref = useRef<HTMLDialogElement>(null)
  const [section, set] = useState<Section>()
  const previous = useRef('#/milky-way/solar-system')
  useEffect(() => {
    function sync (event?: HashChangeEvent) {
      const next = sectionFor(location.hash)
      if (next && event) {
        const old = new URL(event.oldURL).hash
        if (old && !sectionFor(old)) previous.current = old
      }
      set(next)
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    const dialog = ref.current!
    if (!section) { dialog.close(); return }
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    dialog.querySelector('h2')?.focus()
    document.title = sections[section] + ' | Cosmos3D'
  }, [section])
  function close () { location.hash = previous.current }
  return <dialog ref={ref} className="cosmos-dialog article" aria-labelledby="page-title"
    onCancel={e => { e.preventDefault(); close() }} onClick={e => { if (e.target === ref.current) close() }}>
    {section && <article><header><h2 tabIndex={-1} id="page-title">{sections[section]}</h2><button aria-label="Close page" onClick={close}>×</button></header>
      <Article section={section} /><ProjectLinks /></article>}
  </dialog>
}
