"""Generate the static site served from the repository root."""
import hashlib
import html
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parent
ORIGIN = "https://" + (ROOT / "CNAME").read_text().strip()
LANGUAGES = {
    "fr": {"home": "/", "cv": "/cv/", "contact": "/contact/", "legal": "/mentions-legales/"},
    "en": {"home": "/en/", "cv": "/en/resume/", "contact": "/en/contact/", "legal": "/en/legal/"},
}
METADATA = {
    "fr": {
        "home": ("Arnaud Dupont, ingénieur logiciel", "Arnaud Dupont, ingénieur logiciel spécialisé en développement full stack, validation, support et gestion de projets."),
        "cv": ("CV et dossier de compétences d’Arnaud Dupont", "Consultez le parcours d’Arnaud Dupont et téléchargez son CV et son dossier de compétences techniques."),
        "contact": ("Contacter Arnaud Dupont", "Contactez Arnaud Dupont, ingénieur logiciel, par e-mail ou sur LinkedIn."),
        "legal": ("Mentions légales | arnaud.engineer", "Éditeur, hébergement et politique de données personnelles du site arnaud.engineer."),
    },
    "en": {
        "home": ("Arnaud Dupont, software engineer", "Arnaud Dupont, software engineer working in full-stack development, software validation, support and project management."),
        "cv": ("Arnaud Dupont’s résumé and skills portfolio", "Explore Arnaud Dupont’s software engineering experience and download his résumé and technical skills portfolio."),
        "contact": ("Contact Arnaud Dupont", "Get in touch with software engineer Arnaud Dupont by email or on LinkedIn."),
        "legal": ("Legal notice | arnaud.engineer", "Publisher, hosting and personal data policy for arnaud.engineer."),
    },
}
TOKEN = re.compile(r"{{\s*([\w.]+)\s*}}")


def substitute(template, values):
    def replacement(match):
        value = values
        for key in match[1].split("."):
            value = value[key]
        return html.escape(value)

    return TOKEN.sub(replacement, template)


def render_page(layout, translations, language, page, route):
    title, description = METADATA[language][page]
    alternates = {lang: routes[page] for lang, routes in LANGUAGES.items()}
    tags = [
        f"<title>{html.escape(title)}</title>",
        f'<meta name="description" content="{html.escape(description)}">',
        f'<link rel="canonical" href="{ORIGIN}{route}">',
    ]
    tags.extend(
        f'<link rel="alternate" hreflang="{lang}" href="{ORIGIN}{path}">'
        for lang, path in {**alternates, "x-default": alternates["fr"]}.items()
    )
    if page == "legal":
        tags.append('<meta name="robots" content="noindex">')

    if page == "home":
        tags.append('<link rel="preload" as="image" href="assets/img/wam.webp" fetchpriority="high">')

    body = (SOURCE / "pages" / f"{page}.html").read_text()
    document = (
        layout.replace("{{ metadata }}", "\n\t\t\t".join(tags))
        .replace("{{ content }}", body)
    )
    document = substitute(document, {
        **translations, "language": language, "routes": LANGUAGES[language],
        "alternates": alternates,
        "labels": {
            "loading": "Chargement du site" if language == "fr" else "Loading the site",
            "home": "Accueil" if language == "fr" else "Home",
            "portrait": "Portrait d’Arnaud Dupont" if language == "fr" else "Portrait of Arnaud Dupont",
            "resume_preview": "Aperçu du CV d’Arnaud Dupont" if language == "fr" else "Preview of Arnaud Dupont’s résumé",
        },
    })
    document = re.sub(r'((?:src|href)=")(assets/|lib/|style\.css")', r"\1/\2", document)
    return "\n".join(line.rstrip() for line in document.splitlines()).rstrip() + "\n"


def generated_files():
    layout = (SOURCE / "layout.html").read_text()
    for asset in ("style.css", "script.js"):
        version = hashlib.sha256((ROOT / asset).read_bytes()).hexdigest()[:12]
        layout = layout.replace(f'{asset}"', f'{asset}?v={version}"')
    sitemap = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9")
    for language, routes in LANGUAGES.items():
        translations = json.loads((SOURCE / "texts" / f"{language}.json").read_text())
        for page, route in routes.items():
            yield ROOT / route.strip("/") / "index.html", render_page(
                layout, translations, language, page, route
            )
            if page != "legal":
                ET.SubElement(ET.SubElement(sitemap, "url"), "loc").text = ORIGIN + route

    ET.indent(sitemap)
    yield ROOT / "sitemap.xml", ET.tostring(sitemap, encoding="unicode", xml_declaration=True) + "\n"
    yield ROOT / "robots.txt", f"User-agent: *\nAllow: /\nSitemap: {ORIGIN}/sitemap.xml\n"


def main():
    if sys.argv[1:] == ["--check"]:
        stale = [
            str(path.relative_to(ROOT))
            for path, content in generated_files()
            if not path.is_file() or path.read_text() != content
        ]
        if stale:
            sys.exit("Regenerate: " + ", ".join(stale))
        return
    if sys.argv[1:]:
        sys.exit("Usage: python3 _source/build.py [--check]")
    for path, content in generated_files():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content)


if __name__ == "__main__":
    main()
