// What the licences of everything that's in the page ask to be said, for About. Something new that comes from somebody
// else (a synth's recordings, a catalogue, code) goes here, and in README.md.
import { h } from "./dom.js";

const link = (t, u) => h("a", { href: u, target: "_blank", rel: "noopener" }, t);
const BY3 = () => link("CC BY 3.0", "https://creativecommons.org/licenses/by/3.0/"), BY4 = () => link("CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"), CC0 = () => link("CC0 1.0", "https://creativecommons.org/publicdomain/zero/1.0/");

// Word for word, as their licences ask.
const STARS = `Copyright (c) 2015, Olaf Frohn
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
const AUDIO = `Copyright (C) 2010, 2011 Google Inc. All rights reserved.
Copyright (C) 2010 Apple Inc. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met: 1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer. 2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution. 3. Neither the name of Apple Computer, Inc. ("Apple") nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY APPLE AND ITS CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL APPLE OR ITS CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`;
const LIBC = `Copyright © 2005-2020 Rich Felker, et al.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Some of its maths: Copyright © 1993, 2004 Sun Microsystems, Inc. Developed at SunPro, a Sun Microsystems, Inc. business. Permission to use, copy, modify, and distribute this software is freely granted, provided that this notice is preserved. Other parts: Copyright © 2017-2018 Arm Limited, under the terms above.`;
const whole = (name, text) => h("details", {}, h("summary", {}, name), ...text.split("\n\n").map((p) => h("p", {}, p)));

export const credits = () => [
  h("h3", {}, "Pianos"),
  h("p", {}, "Modelled from these recordings, which were changed into measurements and short strike sounds."),
  h("ul", {},
    h("li", {}, link("Salamander Grand Piano V3", "https://github.com/sfzinstruments/SalamanderGrandPiano"), ", Alexander Holm. ", BY3()),
    h("li", {}, link("The bitKlavier Grand", "https://bitklavier.com/the-bitklavier-grand/"), ", Daniel Trueman, Andrés Villalta, Matthew Wang, Jeffrey Gordon, Katie Chou and Christien Ayers. ", BY4()),
    h("li", {}, "Prepared piano samples, Kurt James Werner. ", BY3()),
    h("li", {}, "University of Iowa Musical Instrument Samples"),
    h("li", {}, "Versilian Community Sample Library, with the Knight upright by Simon Dalzell. ", CC0())),
  h("h3", {}, "Strings"),
  h("p", {}, "String Model is calculated, and was fitted to these recordings and measurements. How a room hears it, and the start of a cello's notes, are made from the first two."),
  h("ul", {},
    h("li", {}, link("VSCO 2 Community Edition", "https://github.com/sgossner/VSCO-2-CE"), ", Versilian Studios. ", CC0()),
    h("li", {}, link("Karoryfer x bigcat cello", "https://github.com/sfzinstruments/karoryfer-bigcat.cello"), ", Karoryfer Lecolds and bigcat instruments, played by Kamila Borowiak. ", CC0()),
    h("li", {}, "Good-sounds, ", link("cello", "https://freesound.org/people/MTG/packs/20236/"), " and ", link("violin", "https://freesound.org/people/MTG/packs/20224/"), " single notes, Music Technology Group, Universitat Pompeu Fabra: Romaní Picas, Parra Rodríguez, Dabiri, Tokuda, Hariya, Oishi and Serra, 2015. Changed into measurements. ", BY3()),
    h("li", {}, link("A collection of bowed responses of cello strings", "https://doi.org/10.5281/zenodo.17749110"), ", A. Lampis, V. Chatziioannou and A. Mayer, mdw, 2025. Changed into settings. ", BY4()),
    h("li", {}, link("Bridge force waveforms obtained by systematically bowing various cello G-string models", "https://doi.org/10.5281/zenodo.13374477"), ", A. Lampis, A. Mayer and V. Chatziioannou, mdw, 2024. Changed into measurements. ", BY4()),
    h("li", {}, "University of Iowa Musical Instrument Samples")),
  h("h3", {}, "Flute, horn and reed organ"),
  h("p", {}, "All three are calculated, with no recordings in them. The flute and the horn were fitted to measurements of the University of Iowa Musical Instrument Samples. The flute follows the dimensions published by P. Dickens (UNSW, 2007) and the jet of Terrien and others (arXiv:1402.3143); the horn follows an Alexander double horn's, from Musical Instrument Museums Edinburgh, and Myers and others (2012)."),
  h("h3", {}, "Stars"),
  h("p", {}, "From the catalogue in ", link("d3-celestial", "https://github.com/ofrohn/d3-celestial"), ". Copyright © 2015 Olaf Frohn. BSD 3-Clause."),
  h("h3", {}, "Code"),
  h("p", {}, "Parts of the instruments' sound follow Chromium's Web Audio. Copyright © 2010, 2011 Google Inc. and © 2010 Apple Inc. BSD 3-Clause."),
  h("p", {}, "They're built with the musl C library. Copyright © 2005-2020 Rich Felker and others. MIT."),
  h("h3", {}, "Licences in full"), whole("d3-celestial", STARS), whole("Chromium's Web Audio", AUDIO), whole("musl", LIBC),
];
