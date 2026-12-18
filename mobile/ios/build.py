"""Create the optional, static iOS action. Never embed a session or a video."""
from pathlib import Path
import plistlib
import subprocess
import tempfile

name = "Shin Su Album"
domain = "https://media.shinsulab.com/album/video.mp4"
download = "3E7B5179-A3DF-4357-ACB5-93B0C9F19F23"

def string(value, variables=None):
    return {"WFSerializationType": "WFTextTokenString", "Value": {
        "string": value, "attachmentsByRange": variables or {}}}

def action(kind, **parameters):
    return {"WFWorkflowActionIdentifier": "is.workflow.actions."+kind,
            "WFWorkflowActionParameters": parameters}

def workflow():
    headers = {"WFSerializationType":"WFDictionaryFieldValue","Value":{
        "WFDictionaryFieldValueItems":[{
            "WFItemType":0, "WFKey":string("X-Shin-Album"),
            "WFValue":string("\ufffc", {"{0, 1}":{"Type":"ExtensionInput"}})
        }]}}
    source = {"WFSerializationType":"WFTextTokenAttachment", "Value":{
        "Type":"ActionOutput", "OutputUUID":download, "OutputName":"Contents of URL"}}
    return {
        "WFWorkflowName":name, "WFWorkflowClientVersion":"3036.0.4",
        "WFWorkflowMinimumClientVersion":900, "WFWorkflowMinimumClientVersionString":"900",
        "WFWorkflowHasShortcutInputVariables":True,
        "WFWorkflowIcon":{"WFWorkflowIconStartColor":463140863,"WFWorkflowIconGlyphNumber":59771},
        "WFWorkflowInputContentItemClasses":["WFStringContentItem"],
        "WFWorkflowTypes":[], "WFWorkflowImportQuestions":[],
        "WFWorkflowActions":[
            action("downloadurl",WFURL=string(domain),WFHTTPMethod="GET",WFHTTPHeaders=headers,UUID=download),
            action("savetocameraroll",WFInput=source,UUID="B6672CF7-39CB-40EF-A2AD-61FCF467239E")
        ]
    }

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir=Path(__file__).resolve().parent) as tmp:
        src = Path(tmp) / (name+".shortcut")
        src.write_bytes(plistlib.dumps(workflow(),fmt=plistlib.FMT_BINARY))
        output = Path(__file__).resolve().parent / (name+".shortcut")
        subprocess.run(["shortcuts","sign","--mode","anyone","--input",src,"--output",output],check=True,timeout=50)
